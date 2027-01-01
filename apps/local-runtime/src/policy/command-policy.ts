import fs from "node:fs";
import path from "node:path";
import { TaskRiskLevel, type ProjectId } from "@relay/contracts";
import type { RuntimeConfig } from "../config/config.js";
import { sha256Hex } from "../database/ids.js";
import type { AuditLog } from "../events/audit-log.js";
import {
  isDriveRelativeWindowsPath,
  isPathWithin,
  isUncOrDevicePath,
  normalizeForComparison,
  type AllowedProjectOp,
  type ProjectAuthorizationService,
} from "../authorization/project-authorization.js";

export interface CommandTemplate {
  id: string;
  /** Must be an absolute canonical path to the authorized executable. */
  executable: string;
  allowedArgPatterns: readonly RegExp[];
  requiredOp: AllowedProjectOp;
  riskLevel: TaskRiskLevel;
  maxTimeoutMs?: number;
  envAllowlist?: readonly string[];
  allowDoubleDash?: boolean;
  /** Optional allowlist of trusted parent directories for this executable. */
  trustedDirs?: readonly string[];
  /** Optional pinned SHA-256 hex digest of the executable binary. */
  expectedSha256?: string;
  /**
   * Optional 0-based argument indices treated as opaque prompt text (spawned with shell: false).
   * Still rejects NUL bytes and enforces maxPromptArgBytes (default 64 KiB).
   * Never relaxes validation for any other argument index.
   */
  promptArgIndices?: readonly number[];
  /** Maximum UTF-8 byte length permitted for an opaque prompt argument (default 65_536). */
  maxPromptArgBytes?: number;
  /**
   * Optional host env var names (e.g. ANTHROPIC_API_KEY) that ProcessSupervisor may forward
   * directly to the spawned CLI without exposing them in sanitizedEnv, SQLite, or audit logs.
   */
  inheritedSecretEnvKeys?: readonly string[];
}

export interface CommandPolicyRequest {
  projectId: ProjectId;
  commandId: string;
  executable: string;
  args: readonly string[];
  workingDir: string;
  env?: Readonly<Record<string, string | undefined>>;
  timeoutMs?: number;
  approved?: boolean;
  requestedBy?: "user" | "mcp_client" | "runtime";
}

export type PolicyDecisionKind = "allow" | "require_approval" | "deny";

export interface PolicyEvaluationResult {
  allowed: boolean;
  decision: PolicyDecisionKind;
  riskLevel: TaskRiskLevel;
  effectiveTimeoutMs: number;
  resolvedExecutable?: string;
  executableSha256?: string;
  workingDirRealpath?: string;
  sanitizedEnv: Record<string, string>;
  reasons: string[];
}

const SHELL_BINARIES = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "fish",
  "cmd",
  "cmd.exe",
  "powershell",
  "powershell.exe",
  "pwsh",
  "pwsh.exe",
]);

const SHELL_METACHAR_PATTERN = /[;&|><`\0\r\n]|\$\(/;

const SECRET_ENV_NAME_PATTERN =
  /(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL|AUTH)/i;

function normalizeExecutableBase(executable: string): string {
  return path.basename(executable).toLowerCase();
}

function resolveExecutableRealpath(rawExecutable: string): string {
  return typeof fs.realpathSync.native === "function"
    ? fs.realpathSync.native(rawExecutable)
    : fs.realpathSync(rawExecutable);
}

export function computeExecutableIdentity(executablePath: string): {
  realpath: string;
  sha256: string;
} {
  const realpath = resolveExecutableRealpath(executablePath);
  const stat = fs.statSync(realpath);
  if (!stat.isFile()) {
    throw new Error(`Executable path is not a regular file: ${realpath}`);
  }
  const digest = sha256Hex(fs.readFileSync(realpath));
  return { realpath, sha256: digest };
}

export class CommandExecutionPolicy {
  private readonly templates = new Map<string, CommandTemplate>();
  private readonly authorization: ProjectAuthorizationService;
  private readonly auditLog: AuditLog;
  private readonly config: RuntimeConfig;

  constructor(
    authorization: ProjectAuthorizationService,
    auditLog: AuditLog,
    config: RuntimeConfig,
    initialTemplates: readonly CommandTemplate[] = [],
  ) {
    this.authorization = authorization;
    this.auditLog = auditLog;
    this.config = config;
    for (const template of initialTemplates) {
      this.registerTemplate(template);
    }
  }

  public registerTemplate(template: CommandTemplate): void {
    const base = normalizeExecutableBase(template.executable);
    if (SHELL_BINARIES.has(base)) {
      throw new Error(`Refusing to register shell wrapper executable '${template.executable}'`);
    }
    if (!path.isAbsolute(template.executable) || template.executable.includes("\0")) {
      throw new Error(`Command template '${template.id}' must specify an absolute executable path`);
    }
    if (template.executable.split(/[\\/]+/).includes("..")) {
      throw new Error(
        `Command template '${template.id}' executable path must not contain '..' segments`,
      );
    }
    this.templates.set(template.id, template);
  }

  public getTemplate(commandId: string): CommandTemplate | undefined {
    return this.templates.get(commandId);
  }

  public listTemplates(): CommandTemplate[] {
    return [...this.templates.values()];
  }

  public evaluate(request: CommandPolicyRequest): PolicyEvaluationResult {
    const reasons: string[] = [];
    const actor = request.requestedBy ?? "runtime";

    const template = this.templates.get(request.commandId);
    if (!template) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: TaskRiskLevel.Destructive,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [`Command template '${request.commandId}' is not allowlisted`],
      });
    }

    if (
      !request.executable ||
      typeof request.executable !== "string" ||
      request.executable.includes("\0") ||
      SHELL_METACHAR_PATTERN.test(request.executable)
    ) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: ["Malformed executable path or forbidden metacharacters"],
      });
    }

    const baseExec = normalizeExecutableBase(request.executable);
    if (SHELL_BINARIES.has(baseExec)) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: TaskRiskLevel.Destructive,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [`Shell wrapper '${request.executable}' is forbidden`],
      });
    }

    if (isUncOrDevicePath(request.executable) && !this.config.allowUncPaths) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: ["UNC/network/device executable paths are denied"],
      });
    }

    if (isDriveRelativeWindowsPath(request.executable)) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: ["Ambiguous drive-relative executable path is denied"],
      });
    }

    if (!path.isAbsolute(request.executable)) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [
          `Executable path must be absolute (PATH lookup / relative paths denied): '${request.executable}'`,
        ],
      });
    }

    if (request.executable.split(/[\\/]+/).includes("..")) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: ["Executable path must not contain '..' traversal segments"],
      });
    }

    let resolvedExecutable: string;
    let executableSha256: string;
    let resolvedTemplateExec: string;
    try {
      resolvedTemplateExec = resolveExecutableRealpath(template.executable);
      const identity = computeExecutableIdentity(request.executable);
      resolvedExecutable = identity.realpath;
      executableSha256 = identity.sha256;
    } catch (err) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [
          `Executable resolution or identity check failed: ${err instanceof Error ? err.message : String(err)}`,
        ],
      });
    }

    // Never match by basename alone: require exact canonical realpath equality.
    if (
      normalizeForComparison(resolvedExecutable) !== normalizeForComparison(resolvedTemplateExec)
    ) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [
          `Canonical executable path '${resolvedExecutable}' does not match allowlisted '${resolvedTemplateExec}'`,
        ],
      });
    }

    const trustedDirs = template.trustedDirs ?? this.config.trustedExecutableDirs;
    if (trustedDirs.length > 0) {
      const inTrusted = trustedDirs.some((dir) => {
        try {
          return isPathWithin(resolveExecutableRealpath(dir), resolvedExecutable);
        } catch {
          return false;
        }
      });
      if (!inTrusted) {
        return this.finalize(request, actor, {
          allowed: false,
          decision: "deny",
          riskLevel: template.riskLevel,
          effectiveTimeoutMs: 0,
          sanitizedEnv: {},
          reasons: [`Executable '${resolvedExecutable}' is outside trusted executable directories`],
        });
      }
    }

    if (
      template.expectedSha256 &&
      executableSha256.toLowerCase() !== template.expectedSha256.toLowerCase()
    ) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: ["Executable SHA-256 identity mismatch"],
      });
    }

    const authResult = this.authorization.verifyAccess(
      request.projectId,
      request.workingDir,
      template.requiredOp,
    );
    if (!authResult.authorized || !authResult.resolvedRealpath || !authResult.project) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs: 0,
        sanitizedEnv: {},
        reasons: [authResult.reason ?? "Working directory is not authorized"],
      });
    }

    const projectRoot = authResult.project.realpath;

    const promptIndices = new Set(template.promptArgIndices ?? []);
    const maxPromptBytes = template.maxPromptArgBytes ?? 65_536;

    for (let idx = 0; idx < request.args.length; idx++) {
      const arg = request.args[idx];
      if (typeof arg !== "string") {
        reasons.push("Non-string argument rejected");
        continue;
      }
      if (arg.includes("\0")) {
        reasons.push("Argument contains forbidden NUL byte");
        continue;
      }
      if (promptIndices.has(idx)) {
        if (Buffer.byteLength(arg, "utf8") > maxPromptBytes) {
          reasons.push(`Prompt argument exceeds maxPromptArgBytes (${maxPromptBytes})`);
        }
        continue;
      }
      if (SHELL_METACHAR_PATTERN.test(arg)) {
        reasons.push(`Argument contains forbidden shell metacharacters: '${arg}'`);
        continue;
      }
      if (arg === "--" && !template.allowDoubleDash) {
        reasons.push("Argument injection delimiter '--' is denied");
        continue;
      }
      if (/^cd(\s|$)/i.test(arg.trim())) {
        reasons.push(`Shell directory change argument is denied: '${arg}'`);
        continue;
      }
      const segments = arg.split(/[\\/]+/);
      if (segments.includes("..")) {
        reasons.push(`Path traversal segment ('..') in argument is denied: '${arg}'`);
        continue;
      }
      if (path.isAbsolute(arg) && !isPathWithin(projectRoot, arg)) {
        reasons.push(`Absolute path argument outside authorized project scope: '${arg}'`);
        continue;
      }
      if (
        template.allowedArgPatterns.length > 0 &&
        !template.allowedArgPatterns.some((pattern) => pattern.test(arg))
      ) {
        reasons.push(`Argument '${arg}' does not match template allowlist`);
      }
    }

    const maxAllowedTimeout = Math.min(
      template.maxTimeoutMs ?? this.config.maxTimeoutMs,
      this.config.maxTimeoutMs,
    );
    const requestedTimeout = request.timeoutMs ?? this.config.defaultTimeoutMs;
    if (requestedTimeout <= 0 || !Number.isFinite(requestedTimeout)) {
      reasons.push("Timeout must be a positive finite number");
    }
    const effectiveTimeoutMs = Math.min(Math.max(1, requestedTimeout), maxAllowedTimeout);

    const environmentInput = {
      ...process.env,
      ...(request.env ?? {}),
    };
    const sanitizedEnv = this.filterEnvironment(environmentInput, template.envAllowlist);

    if (reasons.length > 0) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "deny",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs,
        resolvedExecutable,
        executableSha256,
        workingDirRealpath: authResult.resolvedRealpath,
        sanitizedEnv: {},
        reasons,
      });
    }

    const requiresApproval =
      template.riskLevel === TaskRiskLevel.Destructive || template.riskLevel === TaskRiskLevel.Push;

    if (requiresApproval && !request.approved) {
      return this.finalize(request, actor, {
        allowed: false,
        decision: "require_approval",
        riskLevel: template.riskLevel,
        effectiveTimeoutMs,
        resolvedExecutable,
        executableSha256,
        workingDirRealpath: authResult.resolvedRealpath,
        sanitizedEnv,
        reasons: [`Risk level '${template.riskLevel}' requires explicit per-task approval`],
      });
    }

    return this.finalize(request, actor, {
      allowed: true,
      decision: "allow",
      riskLevel: template.riskLevel,
      effectiveTimeoutMs,
      resolvedExecutable,
      executableSha256,
      workingDirRealpath: authResult.resolvedRealpath,
      sanitizedEnv,
      reasons: [],
    });
  }

  private filterEnvironment(
    inputEnv: Readonly<Record<string, string | undefined>>,
    templateAllowlist?: readonly string[],
  ): Record<string, string> {
    const allowedKeys = new Set<string>([
      ...this.config.defaultEnvAllowlist,
      ...(templateAllowlist ?? []),
    ]);
    const allowedLower = new Set([...allowedKeys].map((key) => key.toLowerCase()));
    const filtered: Record<string, string> = {};

    for (const [key, value] of Object.entries(inputEnv)) {
      if (value === undefined) {
        continue;
      }
      if (!allowedLower.has(key.toLowerCase())) {
        continue;
      }
      if (SECRET_ENV_NAME_PATTERN.test(key)) {
        continue;
      }
      filtered[key] = value;
    }

    return filtered;
  }

  private finalize(
    request: CommandPolicyRequest,
    actor: "user" | "mcp_client" | "runtime",
    result: PolicyEvaluationResult,
  ): PolicyEvaluationResult {
    this.auditLog.record({
      actor,
      action: `policy.${result.decision}`,
      target: `${request.projectId}:${request.commandId}`,
      outcome: result.decision === "allow" ? "success" : "denied",
      detail:
        result.reasons.length > 0
          ? result.reasons.join("; ")
          : `Allowed ${result.resolvedExecutable ?? request.executable} (risk=${result.riskLevel}, timeoutMs=${result.effectiveTimeoutMs})`,
      ...(result.executableSha256 ? { contentHash: result.executableSha256 } : {}),
    });
    return result;
  }
}
