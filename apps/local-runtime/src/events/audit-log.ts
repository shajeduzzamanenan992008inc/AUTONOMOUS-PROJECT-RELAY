import type { AuditEvent } from "@relay/contracts";
import type { RelayDatabase } from "../database/database.js";
import { generateId, nowIso } from "../database/ids.js";

export interface RecordAuditInput {
  actor: AuditEvent["actor"];
  action: string;
  target: string;
  outcome: AuditEvent["outcome"];
  detail?: string;
  contentHash?: string;
}

export interface AuditQuery {
  target?: string;
  action?: string;
  outcome?: AuditEvent["outcome"];
  limit?: number;
}

export class AuditLog {
  private readonly database: RelayDatabase;

  constructor(database: RelayDatabase) {
    this.database = database;
  }

  public record(input: RecordAuditInput): AuditEvent {
    const event: AuditEvent = {
      id: generateId("audit"),
      actor: input.actor,
      action: input.action,
      target: input.target,
      outcome: input.outcome,
      detail: input.detail,
      timestamp: nowIso(),
      contentHash: input.contentHash,
    };

    this.database.db
      .prepare(
        `INSERT INTO audit_events (id, actor, action, target, outcome, detail, timestamp, content_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.id,
        event.actor,
        event.action,
        event.target,
        event.outcome,
        event.detail ?? null,
        event.timestamp,
        event.contentHash ?? null,
      );

    return event;
  }

  public list(query: AuditQuery = {}): AuditEvent[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (query.target) {
      conditions.push("target = ?");
      params.push(query.target);
    }
    if (query.action) {
      conditions.push("action = ?");
      params.push(query.action);
    }
    if (query.outcome) {
      conditions.push("outcome = ?");
      params.push(query.outcome);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.max(1, Math.min(query.limit ?? 100, 1000));
    params.push(limit);

    const rows = this.database.db
      .prepare(
        `SELECT id, actor, action, target, outcome, detail, timestamp, content_hash
         FROM audit_events ${where} ORDER BY timestamp ASC, id ASC LIMIT ?`,
      )
      .all(...params) as Array<{
      id: string;
      actor: AuditEvent["actor"];
      action: string;
      target: string;
      outcome: AuditEvent["outcome"];
      detail: string | null;
      timestamp: string;
      content_hash: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      actor: row.actor,
      action: row.action,
      target: row.target,
      outcome: row.outcome,
      ...(row.detail !== null ? { detail: row.detail } : {}),
      timestamp: row.timestamp,
      ...(row.content_hash !== null ? { contentHash: row.content_hash } : {}),
    }));
  }
}
