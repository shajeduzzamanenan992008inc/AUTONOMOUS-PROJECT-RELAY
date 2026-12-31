import type { TaskId, TaskStatus, WorkflowId } from "@relay/contracts";
import type { RelayDatabase } from "../database/database.js";
import { generateId, nowIso } from "../database/ids.js";

export type RuntimeEventType =
  | "task_created"
  | "task_queued"
  | "task_started"
  | "task_progress_updated"
  | "task_completed"
  | "task_failed"
  | "task_cancelled"
  | "task_status_changed"
  | "task_escalated"
  | "task_evidence_ready"
  | "approval_requested"
  | "process_started"
  | "process_terminated"
  | "recovery_initiated"
  | "workflow_state_changed"
  | "agent.detected"
  | "agent.available"
  | "agent.unavailable"
  | "task.queued"
  | "task.dispatched"
  | "task.started"
  | "task.output"
  | "task.progress"
  | "task.completed"
  | "task.failed"
  | "task.cancelled"
  | "task.timeout"
  | "task.approval_required"
  | "task.correction_requested"
  | "task.verification_completed";

export interface RuntimeEvent {
  id: string;
  taskId?: TaskId;
  workflowId?: WorkflowId;
  type: RuntimeEventType;
  from?: TaskStatus;
  to?: TaskStatus;
  details?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface EmitEventInput {
  taskId?: TaskId;
  workflowId?: WorkflowId;
  type: RuntimeEventType;
  from?: TaskStatus;
  to?: TaskStatus;
  details?: string;
  payload?: Record<string, unknown>;
}

export interface EventQuery {
  taskId?: TaskId;
  workflowId?: WorkflowId;
  type?: RuntimeEventType;
  limit?: number;
}

export type RuntimeEventListener = (event: RuntimeEvent) => void;

export class RuntimeEventBus {
  private readonly database: RelayDatabase;
  private readonly listeners = new Set<RuntimeEventListener>();

  constructor(database: RelayDatabase) {
    this.database = database;
  }

  public emit(input: EmitEventInput): RuntimeEvent {
    const event: RuntimeEvent = {
      id: generateId("evt"),
      ...(input.taskId ? { taskId: input.taskId } : {}),
      ...(input.workflowId ? { workflowId: input.workflowId } : {}),
      type: input.type,
      ...(input.from ? { from: input.from } : {}),
      ...(input.to ? { to: input.to } : {}),
      ...(input.details !== undefined ? { details: input.details } : {}),
      ...(input.payload !== undefined ? { payload: input.payload } : {}),
      timestamp: nowIso(),
    };

    this.database.db
      .prepare(
        `INSERT INTO execution_events
          (id, task_id, workflow_id, type, from_status, to_status, details, payload_json, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.id,
        event.taskId ?? null,
        event.workflowId ?? null,
        event.type,
        event.from ?? null,
        event.to ?? null,
        event.details ?? null,
        event.payload ? JSON.stringify(event.payload) : null,
        event.timestamp,
      );

    for (const listener of this.listeners) {
      listener(event);
    }

    return event;
  }

  public subscribe(listener: RuntimeEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public list(query: EventQuery = {}): RuntimeEvent[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (query.taskId) {
      conditions.push("task_id = ?");
      params.push(query.taskId);
    }
    if (query.workflowId) {
      conditions.push("workflow_id = ?");
      params.push(query.workflowId);
    }
    if (query.type) {
      conditions.push("type = ?");
      params.push(query.type);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.max(1, Math.min(query.limit ?? 200, 2000));
    params.push(limit);

    const rows = this.database.db
      .prepare(
        `SELECT id, task_id, workflow_id, type, from_status, to_status, details, payload_json, timestamp
         FROM execution_events ${where} ORDER BY timestamp ASC, id ASC LIMIT ?`,
      )
      .all(...params) as Array<{
      id: string;
      task_id: TaskId | null;
      workflow_id: WorkflowId | null;
      type: RuntimeEventType;
      from_status: TaskStatus | null;
      to_status: TaskStatus | null;
      details: string | null;
      payload_json: string | null;
      timestamp: string;
    }>;

    return rows.map((row) => ({
      id: row.id,
      ...(row.task_id ? { taskId: row.task_id } : {}),
      ...(row.workflow_id ? { workflowId: row.workflow_id } : {}),
      type: row.type,
      ...(row.from_status ? { from: row.from_status } : {}),
      ...(row.to_status ? { to: row.to_status } : {}),
      ...(row.details !== null ? { details: row.details } : {}),
      ...(row.payload_json !== null
        ? { payload: JSON.parse(row.payload_json) as Record<string, unknown> }
        : {}),
      timestamp: row.timestamp,
    }));
  }
}
