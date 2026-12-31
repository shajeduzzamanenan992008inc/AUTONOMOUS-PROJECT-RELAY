import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS, type Migration } from "./migrations.js";

export interface IntegrityCheckResult {
  ok: boolean;
  messages: string[];
}

export class DatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseError";
  }
}

export function sanitizeDatabaseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "[REDACTED]")
    .replace(/(api[_-]?key|token|secret|password)\s*[:=]\s*\S+/gi, "[REDACTED]");
}

function validateMigrationSequence(migrations: readonly Migration[]): Migration[] {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const seen = new Set<number>();

  for (let i = 0; i < sorted.length; i++) {
    const m = sorted[i];
    if (!Number.isInteger(m.version) || m.version < 1) {
      throw new DatabaseError(`Invalid migration version '${String(m.version)}'`);
    }
    if (seen.has(m.version)) {
      throw new DatabaseError(`Duplicate migration version ${m.version}`);
    }
    seen.add(m.version);
    const expected = i + 1;
    if (m.version !== expected) {
      throw new DatabaseError(
        `Non-sequential migration version detected: expected ${expected}, got ${m.version}`,
      );
    }
  }

  return sorted;
}

export class RelayDatabase {
  public readonly db: DatabaseSync;
  public readonly path: string;
  private closed = false;

  constructor(databasePath: string) {
    this.path = databasePath;
    try {
      this.db = new DatabaseSync(databasePath);
      this.configure();
      if (databasePath !== ":memory:" && process.platform !== "win32") {
        try {
          fs.chmodSync(databasePath, 0o600);
        } catch {
          // Non-fatal on filesystems that do not support POSIX mode bits.
        }
      }
    } catch (err) {
      throw new DatabaseError(
        `Failed to initialize SQLite database: ${sanitizeDatabaseError(err)}`,
      );
    }
  }

  private configure(): void {
    this.db.exec("PRAGMA foreign_keys = ON;");
    if (this.path !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec("PRAGMA busy_timeout = 5000;");
  }

  public migrate(migrations: readonly Migration[] = MIGRATIONS): number[] {
    const sorted = validateMigrationSequence(migrations);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare("SELECT version FROM schema_migrations ORDER BY version ASC")
      .all() as Array<{ version: number }>;
    const appliedSet = new Set(appliedRows.map((row) => Number(row.version)));

    const newlyApplied: number[] = [];

    for (const migration of sorted) {
      if (appliedSet.has(migration.version)) {
        continue;
      }
      this.transaction(() => {
        this.db.exec(migration.sql);
        this.db
          .prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)")
          .run(migration.version, migration.name, new Date().toISOString());
      });
      newlyApplied.push(migration.version);
    }

    return newlyApplied;
  }

  public getSchemaVersion(): number {
    const tableExists = this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
      .get() as { name: string } | undefined;
    if (!tableExists) {
      return 0;
    }
    const row = this.db.prepare("SELECT MAX(version) as version FROM schema_migrations").get() as {
      version: number | null;
    };
    return row.version === null ? 0 : Number(row.version);
  }

  public transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // Ignore rollback failure when transaction is already inactive.
      }
      throw err;
    }
  }

  public integrityCheck(): IntegrityCheckResult {
    const rows = this.db.prepare("PRAGMA integrity_check;").all() as Array<{
      integrity_check: string;
    }>;
    const messages = rows.map((row) => String(row.integrity_check));
    return {
      ok: messages.length === 1 && messages[0] === "ok",
      messages,
    };
  }

  public foreignKeyCheck(): Array<{ table: string; rowid: number; parent: string; fkid: number }> {
    return this.db.prepare("PRAGMA foreign_key_check;").all() as Array<{
      table: string;
      rowid: number;
      parent: string;
      fkid: number;
    }>;
  }

  public isClosed(): boolean {
    return this.closed;
  }

  public close(): void {
    if (!this.closed) {
      this.db.close();
      this.closed = true;
    }
  }
}
