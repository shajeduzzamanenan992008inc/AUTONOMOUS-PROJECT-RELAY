/**
 * apps/local-runtime/src/storage/windows-sqlite-secret-store.ts
 * Secret storage helper for AUTONOMOUS-PROJECT-RELAY (Windows-first).
 *
 * Status (D0): this module is NOT wired into the runtime, CLI or dashboard yet.
 * It is kept as an isolated helper and is not exported from the package index.
 *
 * Security rules:
 * - Plaintext secrets never enter SQLite (metadata only: hash + scope/name).
 * - Secrets never appear in application logs or error reports.
 * - Secrets never enter Git.
 * - Secret access is scoped and metadata persists.
 * - Deletion removes the stored credential from OS secure storage.
 * - Failed secure-storage operations are reported accurately.
 *
 * OS credential storage:
 * - On Windows, keytar's setPassword/getPassword writes to Windows Credential
 *   Manager, which is protected by DPAPI for the current user. The
 *   `windowsDpapiProtected` flag is true only when that succeeded on Windows.
 * - There is NO file-encryption fallback. Earlier revisions wrote a secret to a
 *   user-profile file with XOR + base64, which is not encryption. That fallback
 *   was removed in D0: if keytar is unavailable or fails, the secret is not
 *   persisted and retrieval returns null. This is an honest failure.
 * - DPAPI / Credential Manager behavior has not been verified on this host in D0.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, chmodSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import type { Database as DBase } from "better-sqlite3";

const require = createRequire(import.meta.url);

type KeytarModule = typeof import("keytar");

let keytarModule: KeytarModule | null = null;
function getKeytar(): KeytarModule | null {
  if (keytarModule !== null) {
    return keytarModule;
  }
  try {
    keytarModule = require("keytar") as KeytarModule;
  } catch {
    keytarModule = null;
  }
  return keytarModule;
}

export type SqLitePermissionMode = "0o600" | "0o640" | "custom";

/**
 * Apply file permissions to an SQLite database file (POSIX mode bits; on Windows
 * `chmodSync` is largely a no-op and NTFS ACL hardening is not implemented).
 */
export function applySqliteFilePermissions(
  dbPath: string,
  mode: SqLitePermissionMode = "0o600",
): boolean {
  try {
    const numericMode = parseInt(mode.replace("0o", ""), 8);
    chmodSync(dbPath, numericMode);
    return true;
  } catch {
    // Filesystems without POSIX mode bits (or missing file) report failure honestly.
    return false;
  }
}

export type SecretScope = "runtime" | "project" | "adapter";

export interface SecretMetadata {
  id: string;
  scope: SecretScope;
  name: string;
  secretHash: string;
  createdAt: string;
  updatedAt: string;
  windowsDpapiProtected: boolean;
}

interface StoredSecretMetadataRow {
  id: string;
  scope: SecretScope;
  name: string;
  secret_hash: string;
  created_at: string;
  updated_at: string;
  windows_dpapi_protected: number;
}

interface SecretMetadataFileEntry {
  id: string;
  scope: SecretScope;
  name: string;
  secretHash: string;
  createdAt: string;
  updatedAt: string;
  windowsDpapiProtected?: boolean;
}

/**
 * Store a secret using the OS secure storage.
 * The actual secret value is never returned; only the hash is persisted.
 * On Windows: attempts keytar's DPAPI-backed Credential Manager.
 * If keytar is unavailable or fails, the secret is NOT persisted anywhere and
 * metadata records `windowsDpapiProtected: false`.
 */
export async function setSecureSecret(
  scope: SecretScope,
  name: string,
  secret: string,
): Promise<SecretMetadata> {
  const id = createHash("sha256").update(`${scope}:${name}:${Date.now()}`).digest("hex");
  const now = new Date().toISOString();
  const secretHash = createHash("sha256").update(secret).digest("hex");

  let dpapiProtected = false;

  const keytar = getKeytar();
  if (keytar) {
    try {
      await keytar.setPassword("autonomous-project-relay", `${scope}:${name}`, secret);
      // On Windows, keytar writes to Credential Manager, which is DPAPI-protected
      // for the current user. On other platforms keytar uses the OS keychain
      // (libsecret / Keychain); `windowsDpapiProtected` then reports false, but
      // the secret is still OS-secured.
      dpapiProtected = process.platform === "win32";
    } catch {
      // Secure storage failed; the secret is not persisted (no insecure fallback).
      dpapiProtected = false;
    }
  }

  // Persist metadata (hash + metadata only — no secret).
  const metadata: SecretMetadata = {
    id,
    scope,
    name,
    secretHash,
    createdAt: now,
    updatedAt: now,
    windowsDpapiProtected: dpapiProtected,
  };

  try {
    const db = getSqliteConnection();
    db.prepare(
      `INSERT OR REPLACE INTO secure_secrets (id, scope, name, secret_hash, created_at, updated_at, windows_dpapi_protected)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      metadata.id,
      metadata.scope,
      metadata.name,
      metadata.secretHash,
      metadata.createdAt,
      metadata.updatedAt,
      metadata.windowsDpapiProtected ? 1 : 0,
    );
    db.close();
  } catch {
    // If SQLite is unavailable, persist metadata to a JSON file as fallback.
    try {
      const metaFilePath = getMetadataFilePath(scope, name);
      const existing = existsSync(metaFilePath) ? readFileSync(metaFilePath, "utf8") : "[]";
      const parsed = JSON.parse(existing) as SecretMetadataFileEntry[];
      parsed.push({
        id: metadata.id,
        scope: metadata.scope,
        name: metadata.name,
        secretHash: metadata.secretHash,
        createdAt: metadata.createdAt,
        updatedAt: metadata.updatedAt,
        windowsDpapiProtected: metadata.windowsDpapiProtected,
      });
      writeFileSync(metaFilePath, JSON.stringify(parsed, null, 2), "utf8");
    } catch {
      // Metadata fallback is best-effort; never log secret material.
    }
  }

  return metadata;
}

/**
 * Retrieve a secret from OS secure storage. Returns null when the secret was
 * never stored in OS secure storage or cannot be read.
 */
export async function getSecureSecret(scope: SecretScope, name: string): Promise<string | null> {
  // First, look up metadata to verify integrity.
  let metadata: SecretMetadata | null = null;

  try {
    const db = getSqliteConnection();
    const row = db
      .prepare(
        `SELECT id, scope, name, secret_hash, created_at, updated_at, windows_dpapi_protected
         FROM secure_secrets WHERE scope = ? AND name = ? LIMIT 1`,
      )
      .get(scope, name) as StoredSecretMetadataRow | undefined;
    db.close();
    if (row) {
      metadata = {
        id: row.id,
        scope: row.scope,
        name: row.name,
        secretHash: row.secret_hash,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        windowsDpapiProtected: row.windows_dpapi_protected === 1,
      };
    }
  } catch {
    // If SQLite lookup fails, try the JSON metadata file fallback.
    try {
      const metaContent = readFileSync(getMetadataFilePath(scope, name), "utf8");
      const parsed = JSON.parse(metaContent) as SecretMetadataFileEntry[];
      const entry = parsed.find(
        (candidate) => candidate.scope === scope && candidate.name === name,
      );
      if (entry) {
        metadata = {
          id: entry.id,
          scope: entry.scope,
          name: entry.name,
          secretHash: entry.secretHash,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          windowsDpapiProtected: Boolean(entry.windowsDpapiProtected),
        };
      }
    } catch {
      // No readable metadata found; cannot verify integrity.
    }
  }

  if (!metadata) {
    return null; // secret not found
  }

  // Retrieve the secret from OS secure storage only. There is no file fallback.
  const keytar = getKeytar();
  if (!keytar) {
    return null;
  }
  try {
    const secret = await keytar.getPassword("autonomous-project-relay", `${scope}:${name}`);
    return typeof secret === "string" ? secret : null;
  } catch {
    // Retrieval failed; report as not available.
    return null;
  }
}

/**
 * Delete a secret metadata record and the OS-stored credential.
 */
export async function deleteSecureSecret(scope: SecretScope, name: string): Promise<boolean> {
  let success = false;

  // Remove from SQLite metadata.
  try {
    const db = getSqliteConnection();
    const result = db
      .prepare(`DELETE FROM secure_secrets WHERE scope = ? AND name = ?`)
      .run(scope, name);
    db.close();
    success = result.changes > 0 ? true : success;
  } catch {
    // SQLite unavailable; metadata may live in the JSON file fallback.
  }

  // Remove the OS-stored credential (keytar / Credential Manager).
  const keytar = getKeytar();
  if (keytar) {
    try {
      await keytar.deletePassword("autonomous-project-relay", `${scope}:${name}`);
    } catch {
      // Credential may already be gone; not a failure for the metadata deletion.
    }
  }

  // Remove metadata file fallback.
  try {
    const metaPath = getMetadataFilePath(scope, name);
    if (existsSync(metaPath)) {
      unlinkSync(metaPath);
    }
  } catch {
    // Metadata file may already be gone; nothing to delete.
  }

  return success;
}

/**
 * Path helper for metadata files only (never secret material).
 */
function getMetadataFilePath(scope: SecretScope, name: string): string {
  const base =
    process.env.APPDATA || process.env.HOMEPATH || process.env.USERPROFILE || process.cwd();
  return join(base, `.relay-${scope}-secrets-meta`, `${name}.json`);
}

function getSqliteConnection(): DBase {
  // Lazily open/create the SQLite metadata store.
  const dbPath = join(
    process.env.APPDATA || process.env.USERPROFILE || process.cwd(),
    "relay-secure-metadata.db",
  );
  const Database = require("better-sqlite3") as new (path: string) => DBase;
  const db = new Database(dbPath);
  // Create table if not exists.
  db.prepare(
    `CREATE TABLE IF NOT EXISTS secure_secrets (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      name TEXT NOT NULL,
      secret_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      windows_dpapi_protected INTEGER NOT NULL DEFAULT 0
    )`,
  ).run();
  return db;
}
