import {
  TaskMode,
  TaskRiskLevel,
  TaskStatus,
  WorkflowStatus,
  zNewTask,
  type ApprovalRequest,
  type NewTask,
  type ProjectId,
  type Task,
  type TaskError,
  type TaskEvidence,
  type TaskId,
  type TaskResult,
  type TestResult,
  type Workflow,
  type WorkflowId,
} from "@relay/contracts";
import type { ProjectAuthorizationService } from "../authorization/project-authorization.js";
import type { RuntimeConfig } from "../config/config.js";
import type { RelayDatabase } from "../database/database.js";
import { generateId, nowIso, sha256Hex } from "../database/ids.js";
import type { AuditLog } from "../events/audit-log.js";
import type { RuntimeEventBus } from "../events/event-bus.js";
import {
  evaluateAcceptanceCriteria,
  type AcceptanceEvaluationItem,
} from "../execution/acceptance.js";
import { sanitizeUntrustedOutput } from "../execution/sanitizer.js";
import { isTerminalStatus, isValidTransition } from "./state-machine.js";

export class OrchestrationError extends Error {
  public readonly code:
    | "validation_error"
    | "not_found"
    | "invalid_transition"
    | "dependency_cycle"
    | "authorization_denied"
    | "evidence_required"
    | "evidence_integrity_failed"
    | "approval_required"
    | "duplicate_execution"
    | "runtime_not_ready";

  constructor(code: OrchestrationError["code"], message: string) {
    super(message);
    this.name = "OrchestrationError";
    this.code = code;
  }
}

const COMPLETION_GATE_TOKEN = Symbol("COMPLETION_GATE_TOKEN");

export function computeEvidenceContentHash(
  evidence: TaskEvidence,
  stdoutSanitized: string,
  stderrSanitized: string,
): string {
  return sha256Hex(
    JSON.stringify({
      evidence,
      stdout: stdoutSanitized,
      stderr: stderrSanitized,
    }),
  );
}

export interface CreateTaskOptions {
  workflowId?: WorkflowId | null;
  autoQueue?: boolean;
  actor?: "user" | "mcp_client" | "runtime";
}

export interface ListTasksFilter {
  projectId?: ProjectId;
  workflowId?: WorkflowId;
  status?: TaskStatus;
  limit?: number;
}

export interface RecordEvidenceInput {
  stdout?: string;
  stderr?: string;
  diff?: TaskEvidence["diff"];
  testResults?: TestResult;
  filesChanged?: string[];
  metrics?: TaskEvidence["metrics"];
}

export interface StoredEvidence {
  id: string;
  taskId: TaskId;
  projectId: ProjectId | null;
  evidence: TaskEvidence;
  stdoutSanitized: string;
  stderrSanitized: string;
  contentHash: string;
  createdAt: string;
}

export interface ReviewOutcome {
  task: Task;
  allSatisfied: boolean;
  acceptance: AcceptanceEvaluationItem[];
}

export interface CreateWorkflowInput {
  projectId: ProjectId;
  mode: TaskMode;
  name: string;
  taskOrder?: TaskId[];
}

export class TaskOrchestrationEngine {
  private readonly database: RelayDatabase;
  private readonly authorization: ProjectAuthorizationService;
  private readonly events: RuntimeEventBus;
  private readonly auditLog: AuditLog;
  private readonly config: RuntimeConfig;
  private assertReadyFn?: () => void;

  constructor(
    database: RelayDatabase,
    authorization: ProjectAuthorizationService,
    events: RuntimeEventBus,
    auditLog: AuditLog,
    config: RuntimeConfig,
  ) {
    this.database = database;
    this.authorization = authorization;
    this.events = events;
    this.auditLog = auditLog;
    this.config = config;
  }

  /** Attaches a runtime readiness check invoked before mutating or dispatching tasks. */
  public setReadinessGuard(guard: () => void): void {
    this.assertReadyFn = guard;
  }

  private assertReady(): void {
    if (this.assertReadyFn) {
      this.assertReadyFn();
    }
  }

  public createTask(rawInput: NewTask, options: CreateTaskOptions = {}): Task {
    this.assertReady();
    const parsed = zNewTask.safeParse({
      ...rawInput,
      dependsOn: rawInput.dependsOn ?? [],
      acceptanceCriteria: rawInput.acceptanceCriteria ?? [],
      retryPolicy: rawInput.retryPolicy ?? this.config.defaultRetryPolicy,
    });

    if (!parsed.success) {
      throw new OrchestrationError(
        "validation_error",
        `Invalid task payload: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`,
      );
    }

    const input = parsed.data;
    const actor = options.actor ?? "user";
    const taskId = generateId("task") as TaskId;
    const createdAt = nowIso();

    // Validate referenced dependencies exist and would not introduce a cycle.
    for (const depId of input.dependsOn) {
      const dep = this.getTask(depId as TaskId);
      if (!dep) {
        throw new OrchestrationError("not_found", `Dependency task ${depId} does not exist`);
      }
    }
    this.assertAcyclic(taskId, input.dependsOn as TaskId[]);

    // Verify project directory authorization before accepting execution scope.
    const requiredOp = input.riskLevel === TaskRiskLevel.Read ? "read" : "write";
    const authCheck = this.authorization.verifyAccess(
      input.projectId as ProjectId,
      input.workingDir,
      requiredOp,
    );

    const project = this.authorization.getProject(input.projectId as ProjectId);
    if (!project) {
      this.auditLog.record({
        actor,
        action: "task.create",
        target: input.projectId,
        outcome: "denied",
        detail: `Project ${input.projectId} is not registered`,
      });
      throw new OrchestrationError(
        "authorization_denied",
        `Project ${input.projectId} is not registered`,
      );
    }

    const sanitizedDesc = sanitizeUntrustedOutput(input.description, 16_384);
    const initialStatus = TaskStatus.Created;

    this.database.db
      .prepare(
        `INSERT INTO tasks (
          id, workflow_id, project_id, agent_id, mode, title, description, working_dir,
          depends_on_json, acceptance_criteria_json, risk_level, retry_policy_json,
          timeout_ms, created_at, updated_at, status, attempt_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(
        taskId,
        options.workflowId ?? null,
        input.projectId,
        input.agentId ?? null,
        input.mode,
        input.title,
        sanitizedDesc.text,
        authCheck.resolvedRealpath ?? input.workingDir,
        JSON.stringify(input.dependsOn),
        JSON.stringify(input.acceptanceCriteria),
        input.riskLevel,
        JSON.stringify(input.retryPolicy),
        input.timeoutMs ?? null,
        createdAt,
        createdAt,
        initialStatus,
      );

    this.events.emit({
      taskId,
      workflowId: options.workflowId ?? undefined,
      type: "task_created",
      to: TaskStatus.Created,
      details: input.title,
    });

    if (!authCheck.authorized) {
      this.transitionTask(taskId, TaskStatus.Rejected, authCheck.reason ?? "Authorization denied");
      this.auditLog.record({
        actor,
        action: "task.create",
        target: taskId,
        outcome: "denied",
        detail: authCheck.reason ?? "Unauthorized working directory",
      });
      return this.getTaskOrThrow(taskId);
    }

    this.auditLog.record({
      actor,
      action: "task.create",
      target: taskId,
      outcome: "success",
      detail: `Created task '${input.title}' (risk=${input.riskLevel})`,
    });

    if (options.autoQueue !== false) {
      this.transitionTask(taskId, TaskStatus.Queued, "Accepted into queue");
    }

    return this.getTaskOrThrow(taskId);
  }

  public getTask(taskId: TaskId): Task | null {
    const row = this.database.db
      .prepare(
        `SELECT id, workflow_id, project_id, agent_id, mode, title, description, working_dir,
                depends_on_json, acceptance_criteria_json, risk_level, retry_policy_json,
                timeout_ms, created_at, updated_at, status, attempt_count,
                result_json, approved_at, approved_by
         FROM tasks WHERE id = ?`,
      )
      .get(taskId) as TaskRow | undefined;

    return row ? mapTaskRow(row) : null;
  }

  public getTaskOrThrow(taskId: TaskId): Task {
    const task = this.getTask(taskId);
    if (!task) {
      throw new OrchestrationError("not_found", `Task ${taskId} not found`);
    }
    return task;
  }

  public listTasks(filter: ListTasksFilter = {}): Task[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filter.projectId) {
      conditions.push("project_id = ?");
      params.push(filter.projectId);
    }
    if (filter.workflowId) {
      conditions.push("workflow_id = ?");
      params.push(filter.workflowId);
    }
    if (filter.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.max(1, Math.min(filter.limit ?? 200, 1000));
    params.push(limit);

    const rows = this.database.db
      .prepare(
        `SELECT id, workflow_id, project_id, agent_id, mode, title, description, working_dir,
                depends_on_json, acceptance_criteria_json, risk_level, retry_policy_json,
                timeout_ms, created_at, updated_at, status, attempt_count,
                result_json, approved_at, approved_by
         FROM tasks ${where} ORDER BY created_at ASC, id ASC LIMIT ?`,
      )
      .all(...params) as unknown as TaskRow[];

    return rows.map(mapTaskRow);
  }

  public transitionTask(
    taskId: TaskId,
    to: TaskStatus,
    details?: string,
    extra?: {
      incrementAttempt?: boolean;
      result?: TaskResult;
      approvedAt?: string;
      approvedBy?: string;
    },
  ): Task {
    if (to === TaskStatus.Completed) {
      throw new OrchestrationError(
        "invalid_transition",
        `Direct transition to 'completed' is forbidden for task ${taskId}; use reviewAndComplete()`,
      );
    }
    return this.database.transaction(() => this.transitionTaskInternal(taskId, to, details, extra));
  }

  private transitionTaskInternal(
    taskId: TaskId,
    to: TaskStatus,
    details?: string,
    extra?: {
      incrementAttempt?: boolean;
      result?: TaskResult;
      approvedAt?: string;
      approvedBy?: string;
      completionGateToken?: symbol;
    },
  ): Task {
    const task = this.getTaskOrThrow(taskId);
    const from = task.status;

    if (!isValidTransition(from, to)) {
      throw new OrchestrationError(
        "invalid_transition",
        `Invalid task transition from '${from}' to '${to}' for task ${taskId}`,
      );
    }

    if (to === TaskStatus.Completed) {
      if (extra?.completionGateToken !== COMPLETION_GATE_TOKEN) {
        throw new OrchestrationError(
          "invalid_transition",
          `Task ${taskId} can only enter 'completed' through reviewAndComplete()`,
        );
      }
      if (!extra.result?.evidence) {
        throw new OrchestrationError(
          "evidence_required",
          `Cannot mark task ${taskId} completed without verified evidence`,
        );
      }
    }

    const updatedAt = nowIso();
    const attemptCount = extra?.incrementAttempt ? task.attemptCount + 1 : task.attemptCount;
    const resultJson = extra?.result
      ? JSON.stringify(extra.result)
      : task.result
        ? JSON.stringify(task.result)
        : null;

    const updateResult = this.database.db
      .prepare(
        `UPDATE tasks
         SET status = ?, updated_at = ?, attempt_count = ?, result_json = ?,
             approved_at = COALESCE(?, approved_at), approved_by = COALESCE(?, approved_by)
         WHERE id = ? AND status = ?`,
      )
      .run(
        to,
        updatedAt,
        attemptCount,
        resultJson,
        extra?.approvedAt ?? null,
        extra?.approvedBy ?? null,
        taskId,
        from,
      );

    if (Number(updateResult.changes) !== 1) {
      throw new OrchestrationError(
        "invalid_transition",
        `Concurrent state modification detected for task ${taskId}`,
      );
    }

    const eventType = mapStatusToEventType(to);
    this.events.emit({
      taskId,
      workflowId: task.workflowId ?? undefined,
      type: eventType,
      from,
      to,
      details,
    });

    this.events.emit({
      taskId,
      workflowId: task.workflowId ?? undefined,
      type: "task_status_changed",
      from,
      to,
      details,
    });

    if (task.workflowId && isTerminalStatus(to)) {
      this.syncWorkflowProgressInternal(task.workflowId);
    }

    return this.getTaskOrThrow(taskId);
  }

  /**
   * Internal recovery-only transition bypassing readiness check during startup reconciliation.
   */
  public transitionTaskForRecovery(taskId: TaskId, to: TaskStatus, details: string): Task {
    if (to === TaskStatus.Completed) {
      throw new OrchestrationError(
        "invalid_transition",
        "Recovery must never mark a task completed",
      );
    }
    return this.database.transaction(() => this.transitionTaskInternal(taskId, to, details));
  }

  public evaluateQueuedTask(taskId: TaskId): Task {
    this.assertReady();
    const task = this.getTaskOrThrow(taskId);
    if (task.status !== TaskStatus.Queued && task.status !== TaskStatus.BlockedWaitingDeps) {
      throw new OrchestrationError(
        "invalid_transition",
        `Task ${taskId} cannot be evaluated from status '${task.status}'`,
      );
    }

    const depStates = task.dependsOn.map((depId) => this.getTaskOrThrow(depId).status);
    const hasNonTerminalDep = depStates.some((status) => !isTerminalStatus(status));
    const hasFailedDep = depStates.some(
      (status) =>
        status === TaskStatus.Failed ||
        status === TaskStatus.Escalated ||
        status === TaskStatus.Rejected ||
        status === TaskStatus.Cancelled,
    );

    if (hasNonTerminalDep || hasFailedDep) {
      if (task.status === TaskStatus.Queued) {
        return this.transitionTask(
          taskId,
          TaskStatus.BlockedWaitingDeps,
          hasFailedDep
            ? "Blocked because one or more dependencies did not complete"
            : "Waiting for dependencies to reach terminal state",
        );
      }
      return task;
    }

    let current = task;
    if (current.status === TaskStatus.BlockedWaitingDeps) {
      current = this.transitionTask(taskId, TaskStatus.Queued, "All dependencies completed");
    }

    const requiresApproval =
      current.riskLevel === TaskRiskLevel.Destructive || current.riskLevel === TaskRiskLevel.Push;

    if (requiresApproval && !current.approvedAt) {
      this.createApprovalRequest(current.id, current.riskLevel, "user");
      return this.transitionTask(
        current.id,
        TaskStatus.AwaitingApproval,
        `Risk level '${current.riskLevel}' requires explicit approval`,
      );
    }

    return this.transitionTask(current.id, TaskStatus.Dispatched, "Ready for execution");
  }

  public createApprovalRequest(
    taskId: TaskId,
    riskLevel: TaskRiskLevel,
    requestedBy: ApprovalRequest["requestedBy"],
    ttlMs = 3_600_000,
  ): ApprovalRequest {
    const id = generateId("approval");
    const requestedAt = nowIso();
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();

    this.database.db
      .prepare(
        `INSERT INTO approval_requests
          (id, task_id, risk_level, requested_by, requested_at, expires_at, approved)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(id, taskId, riskLevel, requestedBy, requestedAt, expiresAt);

    this.events.emit({
      taskId,
      type: "approval_requested",
      details: `Approval required for risk level '${riskLevel}'`,
      payload: { approvalId: id, riskLevel, expiresAt },
    });

    this.auditLog.record({
      actor: requestedBy,
      action: "approval.request",
      target: taskId,
      outcome: "success",
      detail: `Created approval request ${id} (risk=${riskLevel})`,
    });

    return {
      id,
      taskId,
      riskLevel,
      requestedBy,
      requestedAt,
      expiresAt,
      approved: false,
    };
  }

  public approveTask(taskId: TaskId, approvedBy: string): Task {
    const task = this.getTaskOrThrow(taskId);
    if (task.status !== TaskStatus.AwaitingApproval) {
      throw new OrchestrationError(
        "invalid_transition",
        `Task ${taskId} is in status '${task.status}', not 'awaiting_approval'`,
      );
    }
    const approvedAt = nowIso();

    this.database.db
      .prepare(
        `UPDATE approval_requests
         SET approved = 1, approved_by = ?, approved_at = ?
         WHERE task_id = ? AND approved = 0 AND denied_at IS NULL`,
      )
      .run(approvedBy, approvedAt, taskId);

    this.auditLog.record({
      actor: "user",
      action: "approval.grant",
      target: taskId,
      outcome: "success",
      detail: `Approved by ${approvedBy}`,
    });

    return this.transitionTask(taskId, TaskStatus.Dispatched, `Approved by ${approvedBy}`, {
      approvedAt,
      approvedBy,
    });
  }

  public denyApproval(taskId: TaskId, deniedBy: string, reason?: string): Task {
    const task = this.getTaskOrThrow(taskId);
    if (task.status !== TaskStatus.AwaitingApproval) {
      throw new OrchestrationError(
        "invalid_transition",
        `Task ${taskId} is in status '${task.status}', not 'awaiting_approval'`,
      );
    }
    const deniedAt = nowIso();

    this.database.db
      .prepare(
        `UPDATE approval_requests
         SET denied_at = ?, denied_by = ?, reason = ?
         WHERE task_id = ? AND approved = 0 AND denied_at IS NULL`,
      )
      .run(deniedAt, deniedBy, reason ?? null, taskId);

    this.auditLog.record({
      actor: "user",
      action: "approval.deny",
      target: taskId,
      outcome: "denied",
      detail: reason ?? `Denied by ${deniedBy}`,
    });

    return this.transitionTask(
      taskId,
      TaskStatus.Rejected,
      reason ?? `Approval denied by ${deniedBy}`,
    );
  }

  public recordEvidence(taskId: TaskId, input: RecordEvidenceInput): StoredEvidence {
    const task = this.getTaskOrThrow(taskId);
    const id = generateId("evidence");
    const logId = generateId("log");
    const createdAt = nowIso();

    const cleanStdout = sanitizeUntrustedOutput(input.stdout ?? "", this.config.maxOutputBytes);
    const cleanStderr = sanitizeUntrustedOutput(input.stderr ?? "", this.config.maxOutputBytes);

    const evidence: TaskEvidence = {
      logId,
      ...(input.diff ? { diff: input.diff } : {}),
      ...(input.testResults ? { testResults: input.testResults } : {}),
      filesChanged: input.filesChanged ?? [],
      ...(input.metrics ? { metrics: input.metrics } : {}),
    };

    const contentHash = computeEvidenceContentHash(evidence, cleanStdout.text, cleanStderr.text);

    this.database.db
      .prepare(
        `INSERT INTO task_evidence (
          id, task_id, project_id, log_id, stdout_sanitized, stderr_sanitized, diff_json,
          test_results_json, files_changed_json, metrics_json, content_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        taskId,
        task.projectId,
        logId,
        cleanStdout.text,
        cleanStderr.text,
        evidence.diff ? JSON.stringify(evidence.diff) : null,
        evidence.testResults ? JSON.stringify(evidence.testResults) : null,
        JSON.stringify(evidence.filesChanged),
        evidence.metrics ? JSON.stringify(evidence.metrics) : null,
        contentHash,
        createdAt,
      );

    this.events.emit({
      taskId,
      type: "task_evidence_ready",
      details: `Evidence bundle ${id} recorded`,
      payload: {
        evidenceId: id,
        logId,
        contentHash,
        injectionWarning: cleanStdout.injectionWarning || cleanStderr.injectionWarning,
      },
    });

    this.auditLog.record({
      actor: "runtime",
      action: "evidence.record",
      target: taskId,
      outcome: "success",
      detail: `Recorded evidence ${id}`,
      contentHash,
    });

    return {
      id,
      taskId,
      projectId: task.projectId,
      evidence,
      stdoutSanitized: cleanStdout.text,
      stderrSanitized: cleanStderr.text,
      contentHash,
      createdAt,
    };
  }

  public getLatestEvidence(taskId: TaskId): StoredEvidence | null {
    const row = this.database.db
      .prepare(
        `SELECT id, task_id, project_id, log_id, stdout_sanitized, stderr_sanitized, diff_json,
                test_results_json, files_changed_json, metrics_json, content_hash, created_at
         FROM task_evidence WHERE task_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(taskId) as EvidenceRow | undefined;

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      taskId: row.task_id,
      projectId: row.project_id,
      evidence: {
        logId: row.log_id,
        ...(row.diff_json
          ? { diff: JSON.parse(row.diff_json) as NonNullable<TaskEvidence["diff"]> }
          : {}),
        ...(row.test_results_json
          ? { testResults: JSON.parse(row.test_results_json) as TestResult }
          : {}),
        filesChanged: JSON.parse(row.files_changed_json) as string[],
        ...(row.metrics_json
          ? { metrics: JSON.parse(row.metrics_json) as NonNullable<TaskEvidence["metrics"]> }
          : {}),
      },
      stdoutSanitized: row.stdout_sanitized ?? "",
      stderrSanitized: row.stderr_sanitized ?? "",
      contentHash: row.content_hash,
      createdAt: row.created_at,
    };
  }

  public reviewAndComplete(
    taskId: TaskId,
    options: {
      exitCode: number | null;
      startedAt: string;
      finishedAt: string;
      durationMs: number;
      customResults?: Record<string, { satisfied: boolean; detail?: string }>;
    },
  ): ReviewOutcome {
    return this.database.transaction(() => {
      const task = this.getTaskOrThrow(taskId);
      if (task.status !== TaskStatus.Reviewing) {
        throw new OrchestrationError(
          "invalid_transition",
          `Task ${taskId} must be in 'reviewing' status to complete review (got '${task.status}')`,
        );
      }

      const stored = this.getLatestEvidence(taskId);
      if (!stored) {
        const failed = this.failTaskInternal(
          taskId,
          {
            kind: "internal_error",
            message: "Missing collected evidence during review",
            classifiedAt: nowIso(),
          },
          options,
        );
        return { task: failed, allSatisfied: false, acceptance: [] };
      }

      // Verify evidence belongs to this task AND project.
      if (stored.taskId !== taskId || stored.projectId !== task.projectId) {
        this.auditLog.record({
          actor: "runtime",
          action: "evidence.verify",
          target: taskId,
          outcome: "denied",
          detail: `Evidence ${stored.id} ownership mismatch (evidence.projectId=${String(stored.projectId)}, task.projectId=${task.projectId})`,
        });
        const failed = this.failTaskInternal(
          taskId,
          {
            kind: "internal_error",
            message: `Evidence ${stored.id} does not belong to task ${taskId} in project ${task.projectId}`,
            classifiedAt: nowIso(),
          },
          { ...options, applyRetryPolicy: false },
        );
        return { task: failed, allSatisfied: false, acceptance: [] };
      }

      // Recompute deterministic SHA-256 content hash to detect tampered evidence rows.
      const expectedHash = computeEvidenceContentHash(
        stored.evidence,
        stored.stdoutSanitized,
        stored.stderrSanitized,
      );
      if (expectedHash !== stored.contentHash) {
        this.auditLog.record({
          actor: "runtime",
          action: "evidence.verify",
          target: taskId,
          outcome: "denied",
          detail: `Evidence ${stored.id} content_hash mismatch (possible tampering)`,
          contentHash: expectedHash,
        });
        const failed = this.failTaskInternal(
          taskId,
          {
            kind: "internal_error",
            message: `Evidence ${stored.id} integrity check failed (content_hash mismatch)`,
            classifiedAt: nowIso(),
          },
          { ...options, applyRetryPolicy: false },
        );
        return { task: failed, allSatisfied: false, acceptance: [] };
      }

      const evaluation = evaluateAcceptanceCriteria(task.acceptanceCriteria, {
        exitCode: options.exitCode,
        evidence: stored.evidence,
        sanitizedLog: `${stored.stdoutSanitized}\n${stored.stderrSanitized}`,
        workingDirRealpath: task.workingDir,
        customResults: options.customResults,
      });

      if (evaluation.allSatisfied) {
        const result: TaskResult = {
          outcome: "completed",
          exitCode: options.exitCode,
          startedAt: options.startedAt,
          finishedAt: options.finishedAt,
          durationMs: options.durationMs,
          evidence: stored.evidence,
        };
        const completed = this.transitionTaskInternal(
          taskId,
          TaskStatus.Completed,
          "All acceptance criteria satisfied by verified evidence",
          { result, completionGateToken: COMPLETION_GATE_TOKEN },
        );
        return { task: completed, allSatisfied: true, acceptance: evaluation.items };
      }

      const failedDetails = evaluation.items
        .filter((item) => !item.satisfied)
        .map((item) => `${item.criterionId}: ${item.detail}`)
        .join("; ");

      const failed = this.failTaskInternal(
        taskId,
        {
          kind: "non_zero_exit",
          message: `Acceptance criteria not satisfied (${failedDetails})`,
          classifiedAt: nowIso(),
        },
        { ...options, evidence: stored.evidence },
      );

      return { task: failed, allSatisfied: false, acceptance: evaluation.items };
    });
  }

  public failTask(
    taskId: TaskId,
    error: TaskError,
    options: {
      exitCode?: number | null;
      startedAt?: string;
      finishedAt?: string;
      durationMs?: number;
      evidence?: TaskEvidence;
      applyRetryPolicy?: boolean;
    } = {},
  ): Task {
    return this.database.transaction(() => this.failTaskInternal(taskId, error, options));
  }

  private failTaskInternal(
    taskId: TaskId,
    error: TaskError,
    options: {
      exitCode?: number | null;
      startedAt?: string;
      finishedAt?: string;
      durationMs?: number;
      evidence?: TaskEvidence;
      applyRetryPolicy?: boolean;
    } = {},
  ): Task {
    const task = this.getTaskOrThrow(taskId);
    const finishedAt = options.finishedAt ?? nowIso();
    const result: TaskResult = {
      outcome: "failed",
      exitCode: options.exitCode ?? null,
      startedAt: options.startedAt ?? task.updatedAt,
      finishedAt,
      durationMs: options.durationMs ?? 0,
      evidence: options.evidence ??
        this.getLatestEvidence(taskId)?.evidence ?? {
          logId: "none",
          filesChanged: [],
        },
      failure: error,
    };

    const failedTask = this.transitionTaskInternal(taskId, TaskStatus.Failed, error.message, {
      result,
    });

    if (options.applyRetryPolicy === false) {
      return failedTask;
    }

    if (failedTask.attemptCount < failedTask.retryPolicy.maxRetries) {
      return this.transitionTaskInternal(
        taskId,
        TaskStatus.Queued,
        `Retry scheduled (${failedTask.attemptCount + 1}/${failedTask.retryPolicy.maxRetries})`,
        { incrementAttempt: true },
      );
    }

    return this.transitionTaskInternal(
      taskId,
      TaskStatus.Escalated,
      `Retry cap reached (${failedTask.retryPolicy.maxRetries})`,
    );
  }

  public cancelTask(taskId: TaskId, reason = "Cancelled by user"): Task {
    const task = this.transitionTask(taskId, TaskStatus.Cancelled, reason);
    this.auditLog.record({
      actor: "user",
      action: "task.cancel",
      target: taskId,
      outcome: "success",
      detail: reason,
    });
    return task;
  }

  public createWorkflow(input: CreateWorkflowInput): Workflow {
    const project = this.authorization.getProject(input.projectId);
    if (!project) {
      throw new OrchestrationError(
        "authorization_denied",
        `Project ${input.projectId} is not registered`,
      );
    }

    const id = generateId("workflow") as WorkflowId;
    const timestamp = nowIso();
    const taskOrder = input.taskOrder ?? [];

    this.database.transaction(() => {
      this.database.db
        .prepare(
          `INSERT INTO workflows
            (id, project_id, mode, name, status, task_order_json, current_index, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'planning', ?, 0, ?, ?)`,
        )
        .run(
          id,
          input.projectId,
          input.mode,
          input.name,
          JSON.stringify(taskOrder),
          timestamp,
          timestamp,
        );

      taskOrder.forEach((taskId, index) => {
        const prevTaskId = index > 0 ? taskOrder[index - 1] : null;
        this.database.db
          .prepare(
            `INSERT INTO workflow_steps (id, workflow_id, task_id, step_index, depends_on_task_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(generateId("step"), id, taskId, index, prevTaskId, timestamp);
        this.database.db.prepare("UPDATE tasks SET workflow_id = ? WHERE id = ?").run(id, taskId);
      });
    });

    this.events.emit({
      workflowId: id,
      type: "workflow_state_changed",
      details: `Workflow '${input.name}' created in planning status`,
      payload: { status: WorkflowStatus.Planning },
    });

    return this.getWorkflowOrThrow(id);
  }

  public getWorkflow(workflowId: WorkflowId): Workflow | null {
    const row = this.database.db
      .prepare(
        `SELECT id, project_id, mode, name, status, task_order_json, current_index, created_at, updated_at
         FROM workflows WHERE id = ?`,
      )
      .get(workflowId) as WorkflowRow | undefined;

    return row ? mapWorkflowRow(row) : null;
  }

  public getWorkflowOrThrow(workflowId: WorkflowId): Workflow {
    const workflow = this.getWorkflow(workflowId);
    if (!workflow) {
      throw new OrchestrationError("not_found", `Workflow ${workflowId} not found`);
    }
    return workflow;
  }

  public listWorkflows(projectId?: ProjectId): Workflow[] {
    const rows = (projectId
      ? this.database.db
          .prepare(
            `SELECT id, project_id, mode, name, status, task_order_json, current_index, created_at, updated_at
               FROM workflows WHERE project_id = ? ORDER BY created_at ASC`,
          )
          .all(projectId)
      : this.database.db
          .prepare(
            `SELECT id, project_id, mode, name, status, task_order_json, current_index, created_at, updated_at
               FROM workflows ORDER BY created_at ASC`,
          )
          .all()) as unknown as WorkflowRow[];

    return rows.map(mapWorkflowRow);
  }

  private syncWorkflowProgressInternal(workflowId: WorkflowId): void {
    const workflow = this.getWorkflow(workflowId);
    if (!workflow || workflow.status === WorkflowStatus.Cancelled) {
      return;
    }

    const tasks = workflow.taskOrder
      .map((id) => this.getTask(id))
      .filter((t): t is Task => t !== null);

    if (tasks.length === 0) {
      return;
    }

    let nextIndex = 0;
    for (const t of tasks) {
      if (t.status === TaskStatus.Completed) {
        nextIndex++;
      } else {
        break;
      }
    }

    let nextStatus = workflow.status;
    if (tasks.every((t) => t.status === TaskStatus.Completed)) {
      nextStatus = WorkflowStatus.Completed;
    } else if (
      tasks.some((t) => t.status === TaskStatus.Escalated || t.status === TaskStatus.Rejected)
    ) {
      nextStatus = WorkflowStatus.Paused;
    } else if (workflow.status === WorkflowStatus.Planning) {
      nextStatus = WorkflowStatus.Active;
    }

    this.database.db
      .prepare("UPDATE workflows SET status = ?, current_index = ?, updated_at = ? WHERE id = ?")
      .run(nextStatus, nextIndex, nowIso(), workflowId);

    if (nextStatus !== workflow.status) {
      this.events.emit({
        workflowId,
        type: "workflow_state_changed",
        details: `Workflow transitioned from ${workflow.status} to ${nextStatus}`,
        payload: { from: workflow.status, to: nextStatus, currentIndex: nextIndex },
      });
    }
  }

  private assertAcyclic(newTaskId: TaskId, dependsOn: readonly TaskId[]): void {
    const visited = new Set<TaskId>();
    const stack: TaskId[] = [...dependsOn];

    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) {
        continue;
      }
      if (current === newTaskId) {
        throw new OrchestrationError(
          "dependency_cycle",
          `Task ${newTaskId} introduces a dependency cycle`,
        );
      }
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);
      const task = this.getTask(current);
      if (task) {
        for (const nextDep of task.dependsOn) {
          stack.push(nextDep);
        }
      }
    }
  }
}

interface TaskRow {
  id: TaskId;
  workflow_id: WorkflowId | null;
  project_id: ProjectId;
  agent_id: Task["agentId"];
  mode: TaskMode;
  title: string;
  description: string;
  working_dir: string;
  depends_on_json: string;
  acceptance_criteria_json: string;
  risk_level: TaskRiskLevel;
  retry_policy_json: string;
  timeout_ms: number | null;
  created_at: string;
  updated_at: string;
  status: TaskStatus;
  attempt_count: number;
  result_json: string | null;
  approved_at: string | null;
  approved_by: string | null;
}

interface EvidenceRow {
  id: string;
  task_id: TaskId;
  project_id: ProjectId | null;
  log_id: string;
  stdout_sanitized: string | null;
  stderr_sanitized: string | null;
  diff_json: string | null;
  test_results_json: string | null;
  files_changed_json: string;
  metrics_json: string | null;
  content_hash: string;
  created_at: string;
}

interface WorkflowRow {
  id: WorkflowId;
  project_id: ProjectId;
  mode: TaskMode;
  name: string;
  status: WorkflowStatus;
  task_order_json: string;
  current_index: number;
  created_at: string;
  updated_at: string;
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    projectId: row.project_id,
    agentId: row.agent_id,
    mode: row.mode,
    title: row.title,
    description: row.description,
    workingDir: row.working_dir,
    dependsOn: JSON.parse(row.depends_on_json) as TaskId[],
    acceptanceCriteria: JSON.parse(row.acceptance_criteria_json) as Task["acceptanceCriteria"],
    riskLevel: row.risk_level,
    retryPolicy: JSON.parse(row.retry_policy_json) as Task["retryPolicy"],
    ...(row.timeout_ms !== null ? { timeoutMs: row.timeout_ms } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    attemptCount: row.attempt_count,
    ...(row.result_json ? { result: JSON.parse(row.result_json) as TaskResult } : {}),
    ...(row.approved_at ? { approvedAt: row.approved_at } : {}),
    ...(row.approved_by ? { approvedBy: row.approved_by } : {}),
  };
}

function mapWorkflowRow(row: WorkflowRow): Workflow {
  return {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    name: row.name,
    status: row.status,
    taskOrder: JSON.parse(row.task_order_json) as TaskId[],
    currentIndex: row.current_index,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStatusToEventType(status: TaskStatus) {
  switch (status) {
    case TaskStatus.Queued:
      return "task_queued" as const;
    case TaskStatus.Running:
      return "task_started" as const;
    case TaskStatus.Completed:
      return "task_completed" as const;
    case TaskStatus.Failed:
      return "task_failed" as const;
    case TaskStatus.Cancelled:
      return "task_cancelled" as const;
    case TaskStatus.Escalated:
      return "task_escalated" as const;
    default:
      return "task_status_changed" as const;
  }
}
