import { TaskRiskLevel, TaskStatus, type TaskId } from "@relay/contracts";
import type { RelayDatabase } from "../database/database.js";
import { nowIso } from "../database/ids.js";
import type { AuditLog } from "../events/audit-log.js";
import type { RuntimeEventBus } from "../events/event-bus.js";
import type { TaskOrchestrationEngine } from "../orchestration/task-engine.js";

export interface RecoveryReport {
  startedAt: string;
  interruptedSessionIds: string[];
  stillAlivePids: number[];
  requeuedTaskIds: TaskId[];
  escalatedTaskIds: TaskId[];
  preservedTaskIds: TaskId[];
  alreadyExecuted: boolean;
}

export function isProcessAlive(pid: number | null): boolean {
  if (pid === null || !Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // EPERM indicates the process exists under another owner.
    return code === "EPERM";
  }
}

export class RecoveryService {
  private readonly database: RelayDatabase;
  private readonly engine: TaskOrchestrationEngine;
  private readonly events: RuntimeEventBus;
  private readonly auditLog: AuditLog;
  private lastReport: RecoveryReport | null = null;

  constructor(
    database: RelayDatabase,
    engine: TaskOrchestrationEngine,
    events: RuntimeEventBus,
    auditLog: AuditLog,
  ) {
    this.database = database;
    this.engine = engine;
    this.events = events;
    this.auditLog = auditLog;
  }

  public getLastReport(): RecoveryReport | null {
    return this.lastReport;
  }

  /**
   * Detects interrupted sessions and non-terminal tasks after a restart.
   * Never automatically retries destructive/push operations without explicit re-authorization.
   * Safe to invoke multiple times: if no new open sessions/in-flight tasks exist, returns an idempotent report.
   */
  public recover(options: { force?: boolean } = {}): RecoveryReport {
    if (this.lastReport && !options.force) {
      return { ...this.lastReport, alreadyExecuted: true };
    }

    const startedAt = nowIso();
    const interruptedSessionIds: string[] = [];
    const stillAlivePids: number[] = [];
    const requeuedTaskIds: TaskId[] = [];
    const escalatedTaskIds: TaskId[] = [];
    const preservedTaskIds: TaskId[] = [];

    this.events.emit({
      type: "recovery_initiated",
      details: "Scanning SQLite state for interrupted sessions and in-flight tasks",
    });

    this.auditLog.record({
      actor: "runtime",
      action: "recovery.start",
      target: "runtime",
      outcome: "success",
      detail: "Started crash/restart reconciliation",
    });

    // 1. Reconcile open execution sessions without killing unrelated system processes.
    const openSessions = this.database.db
      .prepare(
        `SELECT id, task_id, pid, status
         FROM agent_execution_sessions
         WHERE status IN ('starting', 'running')`,
      )
      .all() as unknown as Array<{
      id: string;
      task_id: TaskId;
      pid: number | null;
      status: string;
    }>;

    for (const session of openSessions) {
      const alive = isProcessAlive(session.pid);
      if (alive && session.pid !== null) {
        stillAlivePids.push(session.pid);
      }

      this.database.db
        .prepare(
          `UPDATE agent_execution_sessions
           SET status = 'interrupted', finished_at = ?, error_message = ?
           WHERE id = ? AND status IN ('starting', 'running')`,
        )
        .run(
          startedAt,
          alive
            ? `Runtime restarted while execution session was open (pid=${String(session.pid)} still alive; not killed automatically)`
            : "Runtime restarted while execution session was open; reconciled safely",
          session.id,
        );
      interruptedSessionIds.push(session.id);

      this.auditLog.record({
        actor: "runtime",
        action: "recovery.session_interrupted",
        target: session.task_id,
        outcome: "failure",
        detail: `Session ${session.id} (pid=${String(session.pid)}, alive=${String(alive)}) marked interrupted`,
      });
    }

    const interruptedDeliveries = this.database.db
      .prepare(
        `SELECT delivery_id,prompt_id FROM prompt_delivery_attempts WHERE state='dispatching'`,
      )
      .all() as Array<{ delivery_id: string; prompt_id: string }>;
    for (const delivery of interruptedDeliveries) {
      const backoffUntil = new Date(Date.now() + 1_000).toISOString();
      this.database.db
        .prepare(
          `UPDATE prompt_delivery_attempts
           SET state='failed', acknowledged_at=NULL, backoff_until_at=?,
               updated_at=?, sanitized_error='Interrupted during dispatch; acknowledgement unknown'
           WHERE delivery_id=? AND state='dispatching'`,
        )
        .run(backoffUntil, startedAt, delivery.delivery_id);
      this.auditLog.record({
        actor: "runtime",
        action: "recovery.delivery_interrupted",
        target: delivery.prompt_id,
        outcome: "failure",
        detail: `Delivery ${delivery.delivery_id} interrupted during dispatch; marked failed without acknowledgement`,
      });
    }

    // 2. Reconcile tasks that were mid-execution when the previous runtime stopped.
    const inFlightStatuses = new Set<TaskStatus>([
      TaskStatus.Dispatched,
      TaskStatus.Running,
      TaskStatus.CollectingEvidence,
      TaskStatus.Reviewing,
    ]);

    const allTasks = this.engine.listTasks({ limit: 1000 });
    for (const task of allTasks) {
      if (inFlightStatuses.has(task.status)) {
        const isHighRisk =
          task.riskLevel === TaskRiskLevel.Destructive || task.riskLevel === TaskRiskLevel.Push;

        if (isHighRisk) {
          this.engine.transitionTaskForRecovery(
            task.id,
            TaskStatus.Escalated,
            "Interrupted high-risk task requires explicit review; automatic retry denied",
          );
          escalatedTaskIds.push(task.id);
          continue;
        }

        const updated = this.engine.failTask(task.id, {
          kind: "agent_crash",
          message: `Task interrupted in '${task.status}' state during runtime restart`,
          classifiedAt: startedAt,
        });

        if (updated.status === TaskStatus.Queued) {
          requeuedTaskIds.push(task.id);
        } else {
          escalatedTaskIds.push(task.id);
        }
      } else if (
        task.status === TaskStatus.Created ||
        task.status === TaskStatus.Queued ||
        task.status === TaskStatus.BlockedWaitingDeps ||
        task.status === TaskStatus.AwaitingApproval
      ) {
        preservedTaskIds.push(task.id);
      }
    }

    this.auditLog.record({
      actor: "runtime",
      action: "recovery.complete",
      target: "runtime",
      outcome: "success",
      detail: `interruptedSessions=${interruptedSessionIds.length} stillAlivePids=${stillAlivePids.length} requeued=${requeuedTaskIds.length} escalated=${escalatedTaskIds.length} preserved=${preservedTaskIds.length}`,
    });

    const report: RecoveryReport = {
      startedAt,
      interruptedSessionIds,
      stillAlivePids,
      requeuedTaskIds,
      escalatedTaskIds,
      preservedTaskIds,
      alreadyExecuted: false,
    };
    this.lastReport = report;
    return report;
  }
}
