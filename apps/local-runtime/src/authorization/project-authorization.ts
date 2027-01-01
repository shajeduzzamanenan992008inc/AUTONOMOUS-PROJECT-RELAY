import fs from "node:fs";
import path from "node:path";
import type { AuthorizedProject, ProjectId } from "@relay/contracts";
import type { RuntimeConfig } from "../config/config.js";
import type { RelayDatabase } from "../database/database.js";
import { generateId, nowIso, sha256Hex } from "../database/ids.js";
import type { AuditLog } from "../events/audit-log.js";

export type AllowedProjectOp = "read" | "write" | "exec";

export interface RegisterProjectInput {
  path: string;
  displayName?: string;
  allowedOps?: AllowedProjectOp[];
  argAllowlist?: string[];
  grantedBy?: string;
  consentConfirmed: boolean;
}

export interface ProjectAuthorizationRecord {
  id: string;
  projectId: ProjectId;
  consentHash: string;
  allowedOps: AllowedProjectOp[];
  argAllowlist?: string[];
  grantedBy: string;
  grantedAt: string;
  revokedAt?: string;
  revokedBy?: string;
  status: "active" | "revoked";
}

export interface AuthorizationCheckResult {
  authorized: boolean;
  reason?: string;
  project?: AuthorizedProject;
  resolvedRealpath?: string;
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function normalizeForComparison(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

/**
 * Checks whether `targetPath` is equal to or strictly nested within `baseDir`
 * using `path.relative()` instead of vulnerable string-prefix comparisons.
 */
export function isPathWithin(baseDir: string, targetPath: string): boolean {
  const baseNorm = normalizeForComparison(baseDir);
  const targetNorm = normalizeForComparison(targetPath);
  const rel = path.relative(baseNorm, targetNorm);
  if (rel === "") {
    return true;
  }
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Detects UNC paths (\\server\share, //server/share), Windows extended device paths
 * (\\?\..., \\.\...), and ambiguous drive-relative paths (C:foo).
 */
export function isUncOrDevicePath(rawPath: string): boolean {
  return (
    rawPath.startsWith("\\\\") ||
    rawPath.startsWith("//") ||
    rawPath.startsWith("\\\\?\\") ||
    rawPath.startsWith("\\\\.\\")
  );
}

export function isDriveRelativeWindowsPath(rawPath: string): boolean {
  return /^[a-zA-Z]:(?![\\/])/.test(rawPath);
}

function hasTraversalSegment(rawPath: string): boolean {
  const segments = rawPath.split(/[\\/]+/);
  return segments.includes("..");
}

function resolveCanonicalRealpath(rawPath: string): string {
  return typeof fs.realpathSync.native === "function"
    ? fs.realpathSync.native(rawPath)
    : fs.realpathSync(rawPath);
}

export class ProjectAuthorizationService {
  private readonly database: RelayDatabase;
  private readonly auditLog: AuditLog;
  private readonly config: RuntimeConfig;

  constructor(database: RelayDatabase, auditLog: AuditLog, config: RuntimeConfig) {
    this.database = database;
    this.auditLog = auditLog;
    this.config = config;
  }

  public registerProject(input: RegisterProjectInput): AuthorizedProject {
    if (!input.consentConfirmed) {
      this.auditLog.record({
        actor: "user",
        action: "project.register",
        target: input.path || "<empty>",
        outcome: "denied",
        detail: "Explicit consent is required to authorize a project directory",
      });
      throw new AuthorizationError("Explicit consent is required to authorize a project directory");
    }

    const realpath = this.validateRegistrableDirectory(input.path);
    const allowedOps: AllowedProjectOp[] =
      input.allowedOps && input.allowedOps.length > 0 ? [...new Set(input.allowedOps)] : ["read"];
    const grantedBy = input.grantedBy ?? "user";
    const timestamp = nowIso();
    const consentHash = sha256Hex(
      JSON.stringify({
        realpath,
        allowedOps: [...allowedOps].sort(),
        grantedBy,
        argAllowlist: input.argAllowlist ?? [],
      }),
    );

    const existing = this.database.db
      .prepare("SELECT id FROM projects WHERE realpath = ?")
      .get(realpath) as { id: ProjectId } | undefined;

    if (existing) {
      this.auditLog.record({
        actor: "user",
        action: "project.register",
        target: existing.id,
        outcome: "denied",
        detail: "Project directory is already registered",
      });
      throw new AuthorizationError(`Project directory is already registered as ${existing.id}`);
    }

    const projectId = generateId("project") as ProjectId;
    const authId = generateId("auth");
    const displayName = input.displayName?.trim() || path.basename(realpath);

    this.database.transaction(() => {
      this.database.db
        .prepare(
          `INSERT INTO projects (id, realpath, display_name, authorized_at, consent_hash, status, last_accessed_at)
           VALUES (?, ?, ?, ?, ?, 'active', NULL)`,
        )
        .run(projectId, realpath, displayName, timestamp, consentHash);

      this.database.db
        .prepare(
          `INSERT INTO project_authorizations
            (id, project_id, consent_hash, allowed_ops_json, arg_allowlist_json, granted_by, granted_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
        )
        .run(
          authId,
          projectId,
          consentHash,
          JSON.stringify(allowedOps),
          input.argAllowlist ? JSON.stringify(input.argAllowlist) : null,
          grantedBy,
          timestamp,
        );
    });

    this.auditLog.record({
      actor: "user",
      action: "project.register",
      target: projectId,
      outcome: "success",
      detail: `Authorized project ${displayName} (${realpath}) ops=${allowedOps.join(",")}`,
      contentHash: consentHash,
    });

    return {
      id: projectId,
      realpath,
      displayName,
      authorizedAt: timestamp,
      consentHash,
      status: "active",
    };
  }

  public listProjects(): AuthorizedProject[] {
    const rows = this.database.db
      .prepare(
        `SELECT id, realpath, display_name, authorized_at, consent_hash, status, last_accessed_at
         FROM projects ORDER BY authorized_at ASC`,
      )
      .all() as Array<{
      id: ProjectId;
      realpath: string;
      display_name: string;
      authorized_at: string;
      consent_hash: string;
      status: AuthorizedProject["status"];
      last_accessed_at: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      realpath: row.realpath,
      displayName: row.display_name,
      authorizedAt: row.authorized_at,
      consentHash: row.consent_hash,
      status: row.status,
      ...(row.last_accessed_at ? { lastAccessedAt: row.last_accessed_at } : {}),
    }));
  }

  public getProject(projectId: ProjectId): AuthorizedProject | null {
    const row = this.database.db
      .prepare(
        `SELECT id, realpath, display_name, authorized_at, consent_hash, status, last_accessed_at
         FROM projects WHERE id = ?`,
      )
      .get(projectId) as
      | {
          id: ProjectId;
          realpath: string;
          display_name: string;
          authorized_at: string;
          consent_hash: string;
          status: AuthorizedProject["status"];
          last_accessed_at: string | null;
        }
      | undefined;

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      realpath: row.realpath,
      displayName: row.display_name,
      authorizedAt: row.authorized_at,
      consentHash: row.consent_hash,
      status: row.status,
      ...(row.last_accessed_at ? { lastAccessedAt: row.last_accessed_at } : {}),
    };
  }

  public getActiveAuthorization(projectId: ProjectId): ProjectAuthorizationRecord | null {
    const row = this.database.db
      .prepare(
        `SELECT id, project_id, consent_hash, allowed_ops_json, arg_allowlist_json,
                granted_by, granted_at, revoked_at, revoked_by, status
         FROM project_authorizations
         WHERE project_id = ? AND status = 'active'
         ORDER BY granted_at DESC LIMIT 1`,
      )
      .get(projectId) as
      | {
          id: string;
          project_id: ProjectId;
          consent_hash: string;
          allowed_ops_json: string;
          arg_allowlist_json: string | null;
          granted_by: string;
          granted_at: string;
          revoked_at: string | null;
          revoked_by: string | null;
          status: "active" | "revoked";
        }
      | undefined;

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      projectId: row.project_id,
      consentHash: row.consent_hash,
      allowedOps: JSON.parse(row.allowed_ops_json) as AllowedProjectOp[],
      ...(row.arg_allowlist_json
        ? { argAllowlist: JSON.parse(row.arg_allowlist_json) as string[] }
        : {}),
      grantedBy: row.granted_by,
      grantedAt: row.granted_at,
      ...(row.revoked_at ? { revokedAt: row.revoked_at } : {}),
      ...(row.revoked_by ? { revokedBy: row.revoked_by } : {}),
      status: row.status,
    };
  }

  public suspendProject(projectId: ProjectId, suspendedBy = "user"): AuthorizedProject {
    const existing = this.getProject(projectId);
    if (!existing) {
      throw new AuthorizationError(`Project ${projectId} not found`);
    }
    const timestamp = nowIso();
    this.database.transaction(() => {
      this.database.db.prepare("UPDATE projects SET status='suspended' WHERE id=?").run(projectId);
      this.database.db
        .prepare(
          `UPDATE project_authorizations SET revoked_at=?, revoked_by=?
           WHERE project_id=? AND status='active'`,
        )
        .run(timestamp, suspendedBy, projectId);
    });
    this.auditLog.record({
      actor: "user",
      action: "project.suspend",
      target: projectId,
      outcome: "success",
      detail: `Project suspended by ${suspendedBy}`,
    });
    return { ...existing, status: "suspended" };
  }

  public activateProject(projectId: ProjectId, grantedBy = "user"): AuthorizedProject {
    const existing = this.getProject(projectId);
    if (!existing) {
      throw new AuthorizationError(`Project ${projectId} not found`);
    }
    if (existing.status === "active") {
      return existing;
    }
    const timestamp = nowIso();
    const activeAuth = this.database.db
      .prepare(
        `SELECT allowed_ops_json, arg_allowlist_json, consent_hash FROM project_authorizations
         WHERE project_id=? ORDER BY granted_at DESC LIMIT 1`,
      )
      .get(projectId) as
      | {
          allowed_ops_json: string;
          arg_allowlist_json: string | null;
          consent_hash: string;
        }
      | undefined;
    const allowedOpsJson = activeAuth?.allowed_ops_json ?? '["read"]';
    const argAllowlistJson = activeAuth?.arg_allowlist_json ?? null;
    const consentHash = activeAuth?.consent_hash ?? existing.consentHash;
    const authId = generateId("auth");
    this.database.transaction(() => {
      this.database.db.prepare("UPDATE projects SET status='active' WHERE id=?").run(projectId);
      this.database.db
        .prepare(
          `INSERT INTO project_authorizations
           (id,project_id,consent_hash,allowed_ops_json,arg_allowlist_json,granted_by,granted_at,status)
           VALUES (?,?,?,?,?,?,?, 'active')`,
        )
        .run(
          authId,
          projectId,
          consentHash,
          allowedOpsJson,
          argAllowlistJson,
          grantedBy,
          timestamp,
        );
    });
    this.auditLog.record({
      actor: "user",
      action: "project.activate",
      target: projectId,
      outcome: "success",
      detail: `Project activated by ${grantedBy}`,
    });
    return { ...existing, status: "active" };
  }

  public revokeProject(projectId: ProjectId, revokedBy = "user"): AuthorizedProject {
    const existing = this.getProject(projectId);
    if (!existing) {
      this.auditLog.record({
        actor: "user",
        action: "project.revoke",
        target: projectId,
        outcome: "denied",
        detail: "Project not found",
      });
      throw new AuthorizationError(`Project ${projectId} not found`);
    }

    const timestamp = nowIso();
    this.database.transaction(() => {
      this.database.db
        .prepare("UPDATE projects SET status = 'revoked' WHERE id = ?")
        .run(projectId);
      this.database.db
        .prepare(
          `UPDATE project_authorizations
           SET status = 'revoked', revoked_at = ?, revoked_by = ?
           WHERE project_id = ? AND status = 'active'`,
        )
        .run(timestamp, revokedBy, projectId);
    });

    this.auditLog.record({
      actor: "user",
      action: "project.revoke",
      target: projectId,
      outcome: "success",
      detail: `Authorization revoked by ${revokedBy}`,
    });

    return { ...existing, status: "revoked" };
  }

  /**
   * Revalidates that `targetPath` is inside an explicitly authorized, active project directory
   * after resolving canonical real paths (preventing traversal, UNC/device, and symlink escapes).
   */
  public verifyAccess(
    projectId: ProjectId,
    targetPath: string,
    requiredOp: AllowedProjectOp = "read",
  ): AuthorizationCheckResult {
    if (!targetPath || targetPath.includes("\0")) {
      return this.denyAccess(projectId, targetPath, "Invalid or NUL-containing path");
    }

    if (isUncOrDevicePath(targetPath) && !this.config.allowUncPaths) {
      return this.denyAccess(
        projectId,
        targetPath,
        "UNC/network/device paths are denied by policy",
      );
    }

    if (isDriveRelativeWindowsPath(targetPath)) {
      return this.denyAccess(projectId, targetPath, "Ambiguous drive-relative path denied");
    }

    if (hasTraversalSegment(targetPath)) {
      return this.denyAccess(projectId, targetPath, "Path traversal segment ('..') detected");
    }

    if (!path.isAbsolute(targetPath)) {
      return this.denyAccess(projectId, targetPath, "Target path must be absolute");
    }

    const project = this.getProject(projectId);
    if (!project) {
      return this.denyAccess(projectId, targetPath, `Project ${projectId} is not registered`);
    }

    if (project.status !== "active") {
      return this.denyAccess(
        projectId,
        targetPath,
        `Project ${projectId} status is '${project.status}', not 'active'`,
      );
    }

    const auth = this.getActiveAuthorization(projectId);
    if (!auth || !auth.allowedOps.includes(requiredOp)) {
      return this.denyAccess(
        projectId,
        targetPath,
        `Project ${projectId} is not authorized for operation '${requiredOp}'`,
      );
    }

    let projectRealpath: string;
    try {
      projectRealpath = resolveCanonicalRealpath(project.realpath);
    } catch {
      return this.denyAccess(
        projectId,
        targetPath,
        "Authorized project directory no longer exists",
      );
    }

    // Detect broken symlinks pointing outside the authorized directory before falling back to ancestor lookup.
    try {
      const lstat = fs.lstatSync(targetPath);
      if (lstat.isSymbolicLink()) {
        try {
          const linkReal = resolveCanonicalRealpath(targetPath);
          if (!isPathWithin(projectRealpath, linkReal)) {
            return this.denyAccess(
              projectId,
              targetPath,
              "Symlink escapes authorized project directory",
            );
          }
        } catch {
          return this.denyAccess(
            projectId,
            targetPath,
            "Broken or unresolvable symlink rejected (fail closed)",
          );
        }
      }
    } catch {
      // Target does not exist directly; continue to ancestor validation below.
    }

    let resolvedTarget: string;
    try {
      resolvedTarget = resolveCanonicalRealpath(targetPath);
    } catch {
      const parentResolved = this.resolveNearestExistingAncestor(targetPath);
      if (!parentResolved) {
        return this.denyAccess(projectId, targetPath, "Cannot resolve target path realpath");
      }
      if (!isPathWithin(projectRealpath, parentResolved.ancestorRealpath)) {
        return this.denyAccess(
          projectId,
          targetPath,
          "Target path escapes authorized project directory via symlink or parent path",
        );
      }
      resolvedTarget = path.join(parentResolved.ancestorRealpath, parentResolved.relativeTail);
    }

    if (!isPathWithin(projectRealpath, resolvedTarget)) {
      return this.denyAccess(
        projectId,
        targetPath,
        "Resolved realpath escapes authorized project directory",
      );
    }

    const accessedAt = nowIso();
    this.database.db
      .prepare("UPDATE projects SET last_accessed_at = ? WHERE id = ?")
      .run(accessedAt, projectId);

    return {
      authorized: true,
      project: { ...project, realpath: projectRealpath, lastAccessedAt: accessedAt },
      resolvedRealpath: resolvedTarget,
    };
  }

  private resolveNearestExistingAncestor(
    targetPath: string,
  ): { ancestorRealpath: string; relativeTail: string } | null {
    let current = path.resolve(targetPath);
    const tailSegments: string[] = [];

    for (let depth = 0; depth < 64; depth++) {
      try {
        const lstat = fs.lstatSync(current);
        if (lstat.isSymbolicLink() && !fs.existsSync(current)) {
          return null;
        }
        const real = resolveCanonicalRealpath(current);
        return {
          ancestorRealpath: real,
          relativeTail: path.join(...tailSegments),
        };
      } catch {
        const parent = path.dirname(current);
        if (parent === current) {
          return null;
        }
        tailSegments.unshift(path.basename(current));
        current = parent;
      }
    }
    return null;
  }

  private validateRegistrableDirectory(rawPath: string): string {
    if (!rawPath || typeof rawPath !== "string" || rawPath.includes("\0")) {
      throw new AuthorizationError("Project path must be a non-empty string without NUL bytes");
    }

    if (isUncOrDevicePath(rawPath) && !this.config.allowUncPaths) {
      throw new AuthorizationError("UNC/network/device paths are denied by policy");
    }

    if (isDriveRelativeWindowsPath(rawPath)) {
      throw new AuthorizationError("Ambiguous drive-relative path is denied");
    }

    if (hasTraversalSegment(rawPath)) {
      throw new AuthorizationError("Project path must not contain '..' traversal segments");
    }

    if (!path.isAbsolute(rawPath)) {
      throw new AuthorizationError("Project path must be an absolute path");
    }

    let realpath: string;
    try {
      realpath = resolveCanonicalRealpath(rawPath);
    } catch {
      throw new AuthorizationError(`Project path cannot be resolved: ${rawPath}`);
    }

    const stats = fs.statSync(realpath);
    if (!stats.isDirectory()) {
      throw new AuthorizationError(`Project path is not a directory: ${realpath}`);
    }

    const root = path.parse(realpath).root;
    if (normalizeForComparison(realpath) === normalizeForComparison(root)) {
      throw new AuthorizationError("Filesystem root directory cannot be authorized");
    }

    for (const forbidden of this.config.forbiddenDirectories) {
      if (isPathWithin(forbidden, realpath)) {
        throw new AuthorizationError(`System directory cannot be authorized: ${realpath}`);
      }
    }

    let runtimeDirReal: string;
    try {
      runtimeDirReal = resolveCanonicalRealpath(this.config.runtimeInstallDir);
    } catch {
      runtimeDirReal = path.resolve(this.config.runtimeInstallDir);
    }

    if (isPathWithin(runtimeDirReal, realpath)) {
      throw new AuthorizationError(
        "Runtime installation directory (or subdirectory) cannot be authorized",
      );
    }

    return realpath;
  }

  private denyAccess(
    projectId: ProjectId,
    targetPath: string,
    reason: string,
  ): AuthorizationCheckResult {
    this.auditLog.record({
      actor: "runtime",
      action: "project.access",
      target: projectId,
      outcome: "denied",
      detail: `${reason} (path=${targetPath})`,
    });
    return { authorized: false, reason };
  }
}
