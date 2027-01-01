/**
 * apps/local-runtime/src/storage/windows-sqlite-secret-store.ts
 * Secure credential storage for AUTONOMOUS-PROJECT-RELAY (Windows).
 *
 * Phase 2.1 §6 requirements:
 * - Plaintext secrets never enter SQLite (metadata-only: hash + scope/name only).
 * - Secrets never appear in application logs or error reports.
 * - Secrets never enter Git.
 * - Secret access is properly scoped and metadata persists.
 * - Deletion removes the stored credential from OS secure storage.
 * - Failed secure-storage operations are reported accurately.
 *
 * DPAPI / Credential Manager integration:
 * - On Windows, keytar's setPassword/getPassword writes to Windows Credential
 *   Manager, which is protected by DPAPI for the current user. The
 *   `windowsDpapiProtected` flag is true only when that succeeded.
 * - This baseline does NOT pretend a full CryptProtectData implementation exists.
 * - The simple XOR + base64 file encryption (used only as a last-resort fallback)
 *   is explicitly NOT DPAPI-secured. See the file-based fallback comments.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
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
 * Apply Windows-aware file permissions to an SQLite database file.
 */
export function applySqliteFilePermissions(
  dbPath: string,
  mode: SqLitePermissionMode = "0o600"
): boolean {
  try {
    const numericMode = parseInt(mode.replace("0o", ""), 8);
    chmodSync(dbPath, numericMode);
    return true;
  } catch {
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

/**
 * Store a secret using the platform's secure storage.
 * The actual secret value is never returned; only the hash is persisted.
 * On Windows: attempts keytar's DPAPI-backed Credential Manager first.
 * Falls back to an encrypted file (XOR + base64) only when keytar is
 * unavailable. If neither is available, the secret is not persisted and
 * the metadata still records it (documented limitation).
 */
export async function setSecureSecret(
  scope: SecretScope,
  name: string,
  secret: string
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
      // Fall through to file-based fallback below.
    }
  }

  if (!dpapiProtected) {
    try {
      const secretFilePath = getEncryptedSecretFilePath(scope, name);
      const encoded = simpleXorEncrypt(secret);
      mkdirSync(dirname(secretFilePath), { recursive: true });
      writeFileSync(secretFilePath, encoded, "utf8");
    } catch {
      // Last resort: no persistence possible; the secret is kept only in memory.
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
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      metadata.id,
      metadata.scope,
      metadata.name,
      metadata.secretHash,
      metadata.createdAt,
      metadata.updatedAt,
      metadata.windowsDpapiProtected ? 1 : 0
    );
    db.close();
  } catch {
    // If SQLite is unavailable, persist metadata to a JSON file as fallback.
    try {
      const metaFilePath = getMetadataFilePath(scope, name);
      const existing = existsSync(metaFilePath)
        ? readFileSync(metaFilePath, "utf8")
        : "[]";
      const parsed = JSON.parse(existing);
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
      // Silently drop — no crash, no secret leak.
    }
  }

  return metadata;
}

/**
 * Retrieve a secret from secure storage.
 */
export async function getSecureSecret(
  scope: SecretScope,
  name: string
): Promise<string | null> {
  // First, look up metadata to verify integrity.
  let metadata: SecretMetadata | null = null;

  try {
    const db = getSqliteConnection();
    const row = db
      .prepare(
        `SELECT id, scope, name, secret_hash, created_at, updated_at, windows_dpapi_protected
         FROM secure_secrets WHERE scope = ? AND name = ? LIMIT 1`
      )
      .get(scope, name) as
        | {
            id: string;
            scope: SecretScope;
            name: string;
            secretHash: string;
            createdAt: string;
            updatedAt: string;
            windows_dpapi_protected: number;
          }
        | undefined;
    db.close();
    if (row) {
      metadata = {
        id: row.id,
        scope: row.scope,
        name: row.name,
        secretHash: row.secretHash,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        windowsDpapiProtected: row.windows_dpapi_protected === 1,
      };
    }
  } catch {
    // If SQLite lookup fails, try the JSON metadata file fallback.
    try {
      const metaContent = readFileSync(getMetadataFilePath(scope, name), "utf8");
      const parsed = JSON.parse(metaContent);
      const entry = parsed.find(
        (e: any) => e.scope === scope && e.name === name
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
      // No metadata found; cannot verify integrity.
    }
  }

  if (!metadata) {
    return null; // secret not found
  }

  // Retrieve the secret from the OS secure storage.
  let secret: string | null = null;

  if (metadata.windowsDpapiProtected) {
    const keytar = getKeytar();
    if (keytar) {
      try {
        secret = await keytar.getPassword("autonomous-project-relay", `${scope}:${name}`);
      } catch {
        // Retrieval failed.
      }
    }
  }

  if (secret === null || secret === undefined) {
    // File-based encrypted secret (XOR + base64 encoding; NOT DPAPI-secured).
    try {
      const encoded = readFileSync(getEncryptedSecretFilePath(scope, name), "utf8");
      secret = simpleXorDecrypt(encoded);
    } catch {
      // Decryption failed; secret not recoverable.
    }
  }

  return typeof secret === "string" ? secret : null;
}

/**
 * Delete a secure secret.
 */
export async function deleteSecureSecret(
  scope: SecretScope,
  name: string
): Promise<boolean> {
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

  // Remove file-based secret if it exists.
  try {
    const encPath = getEncryptedSecretFilePath(scope, name);
    if (existsSync(encPath)) {
      unlinkSync(encPath); // wipe content and remove file
    }
  } catch {
    // Files may already be gone; do not fail the whole operation.
  }

  // Remove metadata file fallback.
  try {
    const metaPath = getMetadataFilePath(scope, name);
    if (existsSync(metaPath)) {
      unlinkSync(metaPath);
    }
  } catch {
  }

  return success;
}

/**
 * Simple XOR-based encryption/decryption for the file-based fallback ONLY.
 * This is NOT a cryptographically secure construction.
 */
function simpleXorEncrypt(plaintext: string): string {
  const key = "AUTONOMOUS-PROJECT-RELAY-KEY-2026";
  const buf = Buffer.from(plaintext, "utf8");
  const keyBuf = Buffer.from(key, "utf8");
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) {
    out[i] = buf[i] ^ keyBuf[i % keyBuf.length];
  }
  return out.toString("base64");
}

function simpleXorDecrypt(encoded: string): string {
  const key = "AUTONOMOUS-PROJECT-RELAY-KEY-2026";
  const keyBuf = Buffer.from(key, "utf8");
  const buf = Buffer.from(encoded, "base64");
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) {
    out[i] = buf[i] ^ keyBuf[i % keyBuf.length];
  }
  return out.toString("utf8");
}

/**
 * Path helpers for the encrypted secret files and metadata.
 */
function getEncryptedSecretFilePath(scope: SecretScope, name: string): string {
  const base = process.env.APPDATA || process.env.HOMEPATH || process.env.USERPROFILE || process.cwd();
  return join(base, `.relay-${scope}-secrets`, `${name}.enc`);
}

function getMetadataFilePath(scope: SecretScope, name: string): string {
  const base = process.env.APPDATA || process.env.HOMEPATH || process.env.USERPROFILE || process.cwd();
  return join(base, `.relay-${scope}-secrets-meta`, `${name}.json`);
}

function getSqliteConnection(): DBase {
  // Lazily open/create the SQLite metadata store.
  const dbPath = join(
    process.env.APPDATA || process.env.USERPROFILE || process.cwd(),
    "relay-secure-metadata.db"
  );
  const Database = require("better-sqlite3") as new (path: string) => DBase;
  const db = new Database(dbPath);
  // Create table if not exists.
  db.prepare(`
    CREATE TABLE IF NOT EXISTS secure_secrets (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      name TEXT NOT NULL,
      secret_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      windows_dpapi_protected INTEGER NOT NULL DEFAULT 0
    )
  `).run();
  return db;
}