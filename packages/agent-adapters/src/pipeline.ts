import {
  TaskMode,
  TaskStatus,
  type AcceptanceCriterion,
  type AgentId,
  type Task,
  type TaskError,
  type TaskId,
  type TestResult,
} from "@relay/contracts";
import {
  collectGitDiff,
  sanitizeUntrustedOutput,
  sha256Hex,
  type AcceptanceEvaluationItem,
  type LocalRuntime,
  type StoredEvidence,
} from "@relay/local-runtime";
import type { AgentRegistry } from "./registry.js";
import type { AgentExecutionReport } from "./types.js";

export type VerificationRunner = (
  task: Task,
  workingDirRealpath: string,
) => Promise<TestResult | undefined>;

export interface TaskExecutionPipelineOptions {
  /** Optional real test/verification runner executed inside the authorized working directory. */
  verificationRunner?: VerificationRunner;
  /** Maximum unified diff bytes captured from git (default 262_144). */
  maxDiffBytes?: number;
  /** Optional host environment snapshot override passed to adapters during execution/probing. */
  env?: Readonly<Record<string, string | undefined>>;
}

export interface PipelineExecutionResult {
  task: Task;
  dispatched: boolean;
  requiresApproval: boolean;
  blockedByDependencies: boolean;
  selectedAgentId: AgentId | null;
  report?: AgentExecutionReport;
  evidence?: StoredEvidence;
  acceptance?: AcceptanceEvaluationItem[];
  allSatisfied?: boolean;
}

export interface RequestCorrectionInput {
  baseTaskId: TaskId;
  title: string;
  description: string;
  acceptanceCriteria?: AcceptanceCriterion[];
  actor?: "user" | "mcp_client" | "runtime";
}

function mapAgentErrorToTaskErrorKind(
  errorKind: AgentExecutionReport["errorKind"],
): TaskError["kind"] {
  switch (errorKind) {
    case "timeout":
      return "timeout";
    case "policy_denied":
    case "approval_required":
      return "policy_denied";
    case "unavailable":
    case "config_required":
    case "auth_required":
    case "rate_limited":
    case "quota_exceeded":
      return "provider_unavailable";
    case "non_zero_exit":
      return "non_zero_exit";
    default:
      return "internal_error";
  }
}

/**
 * Authoritative Phase 2 execution pipeline wiring LocalRuntime, AgentRegistry,
 * real git diff collection, optional verification runner, evidence persistence,
 * and the mandatory reviewAndComplete() gate. Never completes on exit code 0 alone.
 */
export class TaskExecutionPipeline {
  private readonly runtime: LocalRuntime;
  private readonly registry: AgentRegistry;
  private readonly verificationRunner?: VerificationRunner;
  private readonly maxDiffBytes: number;
  private readonly env?: Readonly<Record<string, string | undefined>>;

  constructor(
    runtime: LocalRuntime,
    registry: AgentRegistry,
    options: TaskExecutionPipelineOptions = {},
  ) {
    this.runtime = runtime;
    this.registry = registry;
    this.verificationRunner = options.verificationRunner;
    this.maxDiffBytes = options.maxDiffBytes ?? 262_144;
    this.env = options.env;
  }

  public async executeTask(
    taskId: TaskId,
    options: {
      preferredAgentId?: AgentId | null;
      actor?: "user" | "mcp_client" | "runtime";
    } = {},
  ): Promise<PipelineExecutionResult> {
    let task = this.runtime.engine.getTaskOrThrow(taskId);
    const actor = options.actor ?? "runtime";

    const requiredOp = task.riskLevel === "read" ? "read" : "write";
    const auth = this.runtime.authorization.verifyAccess(
      task.projectId,
      task.workingDir,
      requiredOp,
    );
    if (!auth.authorized || !auth.resolvedRealpath) {
      const failed =
        task.status === TaskStatus.Failed || task.status === TaskStatus.Rejected
          ? task
          : this.runtime.engine.failTask(
              taskId,
              {
                kind: "permission_denied",
                message: auth.reason ?? "Project authorization denied",
                classifiedAt: new Date().toISOString(),
              },
              { applyRetryPolicy: false },
            );
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: auth.reason ?? "Project authorization denied",
      });
      return {
        task: failed,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: null,
      };
    }

    if (task.status === TaskStatus.Queued || task.status === TaskStatus.BlockedWaitingDeps) {
      task = this.runtime.engine.evaluateQueuedTask(taskId);
    }

    if (task.status === TaskStatus.BlockedWaitingDeps) {
      return {
        task,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: true,
        selectedAgentId: null,
      };
    }

    if (task.status === TaskStatus.AwaitingApproval) {
      this.runtime.events.emit({
        taskId,
        type: "task.approval_required",
        details: `Task ${taskId} requires explicit user approval (risk=${task.riskLevel})`,
        payload: { projectId: task.projectId, riskLevel: task.riskLevel },
      });
      return {
        task,
        dispatched: false,
        requiresApproval: true,
        blockedByDependencies: false,
        selectedAgentId: null,
      };
    }

    if (task.status !== TaskStatus.Dispatched) {
      return {
        task,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: null,
      };
    }

    if (!task.agentId) {
      const reason =
        "No coding agent is explicitly assigned; fail-closed routing requires an active binding";
      const failed = this.runtime.engine.failTask(
        taskId,
        {
          kind: "policy_denied",
          message: reason,
          classifiedAt: new Date().toISOString(),
        },
        { applyRetryPolicy: false },
      );
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: reason,
        payload: { projectId: task.projectId },
      });
      return {
        task: failed,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: null,
      };
    }

    await this.ensureProbed(task.agentId);

    const contextRow = this.runtime.database.db
      .prepare(
        `SELECT chat_connection_id, binding_id, agent_id, execution_id, prompt_id, prompt_version
         FROM execution_routing_context
         WHERE task_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(taskId) as
      | {
          chat_connection_id: string;
          binding_id: string;
          agent_id: string;
          execution_id: string;
          prompt_id: string;
          prompt_version: string;
        }
      | undefined;

    let chatConnectionId = contextRow?.chat_connection_id;
    const executionId = contextRow?.execution_id;
    const promptId = contextRow?.prompt_id;
    const promptVersion = contextRow?.prompt_version;

    if (!chatConnectionId) {
      const bindings = this.runtime.routing
        .listBindings(task.projectId)
        .filter(
          (binding) =>
            Number(binding.enabled) === 1 && String(binding.agent_id) === String(task.agentId),
        );
      if (bindings.length !== 1) {
        const reason =
          bindings.length === 0
            ? "No active exclusive binding authorizes this agent and project"
            : "Ambiguous bindings authorize this project and agent";
        const failed = this.runtime.engine.failTask(
          taskId,
          {
            kind: "policy_denied",
            message: reason,
            classifiedAt: new Date().toISOString(),
          },
          { applyRetryPolicy: false },
        );
        this.runtime.events.emit({
          taskId,
          type: "task.failed",
          details: reason,
          payload: { projectId: task.projectId, agentId: task.agentId },
        });
        return {
          task: failed,
          dispatched: false,
          requiresApproval: false,
          blockedByDependencies: false,
          selectedAgentId: task.agentId,
        };
      }
      chatConnectionId = String(bindings[0].chat_connection_id);
    }

    const routing = this.runtime.routing.verifyDispatch(
      {
        projectId: task.projectId,
        chatConnectionId,
        agentId: String(task.agentId),
        taskId,
        executionId,
        promptId,
        promptVersion,
        workingDir: task.workingDir,
        manualConfirmed: Boolean(task.approvedAt),
      },
      {
        isEnabled: (agentId) => this.registry.isEnabled(agentId as AgentId),
        isAvailable: (agentId) => {
          const probe = this.registry.getProbe(agentId as AgentId);
          return probe?.status === "AVAILABLE";
        },
      },
    );
    if (!routing.allowed) {
      if (promptId) {
        this.runtime.routing.completePromptDelivery(promptId, {
          dispatched: false,
          acknowledged: false,
          sanitizedError: sanitizeUntrustedOutput(routing.reason, 512).text,
        });
      }
      const failed = this.runtime.engine.failTask(
        taskId,
        {
          kind: "policy_denied",
          message: `Pre-dispatch routing denied: ${routing.code}`,
          classifiedAt: new Date().toISOString(),
        },
        { applyRetryPolicy: false },
      );
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: routing.reason,
        payload: { projectId: task.projectId, agentId: task.agentId, code: routing.code },
      });
      return {
        task: failed,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: task.agentId,
      };
    }

    const desiredAgentId = options.preferredAgentId ?? task.agentId ?? null;
    await this.ensureProbed(desiredAgentId);

    const adapter = this.registry.selectAgent({ preferredAgentId: desiredAgentId });
    if (!adapter) {
      const reason = desiredAgentId
        ? `Requested agent '${desiredAgentId}' is unavailable, busy, or unconfigured`
        : "No coding agent is currently available on this host";
      if (promptId) {
        this.runtime.routing.completePromptDelivery(promptId, {
          dispatched: false,
          acknowledged: false,
          sanitizedError: sanitizeUntrustedOutput(reason, 512).text,
        });
      }
      const failed = this.runtime.engine.failTask(
        taskId,
        {
          kind: "provider_unavailable",
          message: reason,
          classifiedAt: new Date().toISOString(),
        },
        { applyRetryPolicy: false },
      );
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: reason,
        payload: { preferredAgentId: desiredAgentId },
      });
      return {
        task: failed,
        dispatched: false,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: desiredAgentId,
      };
    }

    if (promptId) {
      try {
        this.runtime.routing.beginPromptDelivery(promptId);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "Prompt delivery could not dispatch";
        this.runtime.routing.completePromptDelivery(promptId, {
          dispatched: false,
          acknowledged: false,
          sanitizedError: sanitizeUntrustedOutput(reason, 512).text,
        });
        const failed = this.runtime.engine.failTask(
          taskId,
          {
            kind: "provider_unavailable",
            message: reason,
            classifiedAt: new Date().toISOString(),
          },
          { applyRetryPolicy: false },
        );
        return {
          task: failed,
          dispatched: false,
          requiresApproval: false,
          blockedByDependencies: false,
          selectedAgentId: adapter.id,
        };
      }
    }

    const prompt = this.buildPrompt(task);
    const startedAt = new Date().toISOString();
    const startMs = Date.now();

    this.registry.markBusy(adapter.id, taskId);
    this.runtime.events.emit({
      taskId,
      type: "task.dispatched",
      details: `Dispatched to ${adapter.displayName}`,
      payload: { agentId: adapter.id, slug: adapter.slug, projectId: task.projectId },
    });
    this.runtime.events.emit({
      taskId,
      type: "task.started",
      details: `Executing task via ${adapter.displayName}`,
      payload: { agentId: adapter.id, slug: adapter.slug },
    });

    let report: AgentExecutionReport;
    try {
      report = await adapter.execute(this.runtime, {
        taskId,
        projectId: task.projectId,
        workingDir: auth.resolvedRealpath,
        prompt,
        riskLevel: task.riskLevel,
        timeoutMs: task.timeoutMs,
        approved: Boolean(task.approvedAt),
        requestedBy: actor,
        env: this.env,
        onOutput: (stream, text) => {
          this.runtime.events.emit({
            taskId,
            type: "task.output",
            details: text,
            payload: { stream, agentId: adapter.id },
          });
        },
      });
    } finally {
      this.registry.markIdle(adapter.id, taskId);
    }

    const finishedAt = new Date().toISOString();
    const durationMs = Math.max(0, Date.now() - startMs);

    if (promptId) {
      const acknowledged = report.status === "completed";
      const acknowledgmentPayload = JSON.stringify({
        taskId,
        executionId: report.sessionId ?? executionId ?? null,
        status: report.status,
        exitCode: report.exitCode,
        signal: report.signal,
      });
      this.runtime.routing.completePromptDelivery(promptId, {
        dispatched: true,
        acknowledged,
        acknowledgmentId: report.sessionId ?? executionId ?? taskId,
        acknowledgmentHash: sha256Hex(acknowledgmentPayload),
        sanitizedError: acknowledged
          ? undefined
          : sanitizeUntrustedOutput(report.errorMessage ?? report.summary, 512).text,
      });
    }

    // Check if task was cancelled externally while the process ran.
    const latestTask = this.runtime.engine.getTaskOrThrow(taskId);
    if (latestTask.status === TaskStatus.Cancelled) {
      this.runtime.events.emit({
        taskId,
        type: "task.cancelled",
        details: "Task was cancelled during execution",
        payload: { agentId: adapter.id },
      });
      return {
        task: latestTask,
        dispatched: true,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: adapter.id,
        report,
      };
    }

    if (report.status === "cancelled") {
      const cancelled = this.runtime.engine.cancelTask(
        taskId,
        report.errorMessage ?? "Agent execution cancelled",
      );
      this.runtime.events.emit({
        taskId,
        type: "task.cancelled",
        details: report.errorMessage ?? "Agent execution cancelled",
        payload: { agentId: adapter.id, sessionId: report.sessionId },
      });
      return {
        task: cancelled,
        dispatched: true,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: adapter.id,
        report,
      };
    }

    if (report.status === "timed_out") {
      const evidence = this.runtime.engine.recordEvidence(taskId, {
        stdout: report.stdout,
        stderr: report.stderr,
        filesChanged: [],
        metrics: {
          outputBytes:
            Buffer.byteLength(report.stdout, "utf8") + Buffer.byteLength(report.stderr, "utf8"),
        },
      });
      const failed = this.runtime.engine.failTask(
        taskId,
        {
          kind: "timeout",
          message: report.errorMessage ?? "Agent execution timed out",
          classifiedAt: finishedAt,
        },
        {
          exitCode: report.exitCode,
          startedAt,
          finishedAt,
          durationMs,
          evidence: evidence.evidence,
          applyRetryPolicy: false,
        },
      );
      this.runtime.events.emit({
        taskId,
        type: "task.timeout",
        details: report.errorMessage ?? "Agent execution timed out",
        payload: { agentId: adapter.id, sessionId: report.sessionId, durationMs },
      });
      return {
        task: failed,
        dispatched: true,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: adapter.id,
        report,
        evidence,
      };
    }

    if (report.status === "blocked" || report.status === "failed") {
      const collectedDiff = await collectGitDiff(auth.resolvedRealpath, this.maxDiffBytes);
      const evidence = this.runtime.engine.recordEvidence(taskId, {
        stdout: report.stdout,
        stderr: report.stderr,
        ...(collectedDiff ? { diff: collectedDiff.diff } : {}),
        filesChanged: collectedDiff?.filesChanged ?? [],
        metrics: {
          outputBytes:
            Buffer.byteLength(report.stdout, "utf8") + Buffer.byteLength(report.stderr, "utf8"),
        },
      });
      const failed = this.runtime.engine.failTask(
        taskId,
        {
          kind: mapAgentErrorToTaskErrorKind(report.errorKind),
          message: report.errorMessage ?? report.summary ?? "Agent execution failed",
          classifiedAt: finishedAt,
        },
        {
          exitCode: report.exitCode,
          startedAt,
          finishedAt,
          durationMs,
          evidence: evidence.evidence,
          applyRetryPolicy: report.status === "failed",
        },
      );
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: report.errorMessage ?? "Agent execution failed",
        payload: {
          agentId: adapter.id,
          sessionId: report.sessionId,
          errorKind: report.errorKind ?? "unexpected_error",
        },
      });
      return {
        task: failed,
        dispatched: true,
        requiresApproval: false,
        blockedByDependencies: false,
        selectedAgentId: adapter.id,
        report,
        evidence,
      };
    }

    // Exit code 0 from agent process: NEVER mark completed here!
    // Always transition through Running -> CollectingEvidence -> Reviewing -> reviewAndComplete().
    this.runtime.engine.transitionTask(taskId, TaskStatus.Running, `Executed by ${adapter.slug}`);
    this.runtime.engine.transitionTask(
      taskId,
      TaskStatus.CollectingEvidence,
      "Collecting git diff and optional verification results",
    );
    this.runtime.events.emit({
      taskId,
      type: "task.progress",
      details: "Collecting execution evidence",
      payload: { phase: "collecting_evidence", agentId: adapter.id },
    });

    const collectedDiff = await collectGitDiff(auth.resolvedRealpath, this.maxDiffBytes);

    let testResults: TestResult | undefined;
    if (this.verificationRunner) {
      testResults = await this.verificationRunner(latestTask, auth.resolvedRealpath);
    }

    const evidence = this.runtime.engine.recordEvidence(taskId, {
      stdout: report.stdout,
      stderr: report.stderr,
      ...(collectedDiff ? { diff: collectedDiff.diff } : {}),
      ...(testResults ? { testResults } : {}),
      filesChanged: collectedDiff?.filesChanged ?? [],
      metrics: {
        outputBytes:
          Buffer.byteLength(report.stdout, "utf8") + Buffer.byteLength(report.stderr, "utf8"),
      },
    });

    this.runtime.engine.transitionTask(
      taskId,
      TaskStatus.Reviewing,
      "Evaluating acceptance criteria against collected evidence",
    );

    const review = this.runtime.engine.reviewAndComplete(taskId, {
      exitCode: report.exitCode,
      startedAt,
      finishedAt,
      durationMs,
    });

    this.runtime.events.emit({
      taskId,
      type: "task.verification_completed",
      details: review.allSatisfied
        ? "All acceptance criteria satisfied"
        : "One or more acceptance criteria failed",
      payload: {
        allSatisfied: review.allSatisfied,
        criteriaCount: review.acceptance.length,
        failedCriteria: review.acceptance
          .filter((item) => !item.satisfied)
          .map((item) => item.criterionId),
      },
    });

    if (review.allSatisfied) {
      this.runtime.events.emit({
        taskId,
        type: "task.completed",
        details: "Task completed after passing verification gate",
        payload: { agentId: adapter.id, sessionId: report.sessionId, durationMs },
      });
    } else {
      this.runtime.events.emit({
        taskId,
        type: "task.failed",
        details: "Task did not satisfy acceptance criteria",
        payload: { agentId: adapter.id, sessionId: report.sessionId, durationMs },
      });
    }

    return {
      task: review.task,
      dispatched: true,
      requiresApproval: false,
      blockedByDependencies: false,
      selectedAgentId: adapter.id,
      report,
      evidence,
      acceptance: review.acceptance,
      allSatisfied: review.allSatisfied,
    };
  }

  public requestCorrection(input: RequestCorrectionInput): Task {
    const baseTask = this.runtime.engine.getTaskOrThrow(input.baseTaskId);
    const actor = input.actor ?? "mcp_client";

    const cleanDescription = sanitizeUntrustedOutput(input.description, 16_384).text;
    const annotatedDescription = `[correction_of:${baseTask.id}]\n${cleanDescription}`;

    // Only declare a hard dependency when base task is Completed; otherwise a failed/escalated
    // base task would leave the correction permanently blocked in blocked_waiting_deps.
    const dependsOn = baseTask.status === TaskStatus.Completed ? [baseTask.id] : [];

    const correctionTask = this.runtime.engine.createTask(
      {
        projectId: baseTask.projectId,
        agentId: baseTask.agentId,
        mode: TaskMode.TaskCompletion,
        title: input.title,
        description: annotatedDescription,
        workingDir: baseTask.workingDir,
        dependsOn,
        acceptanceCriteria:
          input.acceptanceCriteria && input.acceptanceCriteria.length > 0
            ? input.acceptanceCriteria
            : baseTask.acceptanceCriteria,
        riskLevel: baseTask.riskLevel,
        retryPolicy: baseTask.retryPolicy,
        timeoutMs: baseTask.timeoutMs,
        descriptionSanitized: true,
      },
      {
        actor,
        autoQueue: true,
        workflowId: baseTask.workflowId,
      },
    );

    this.runtime.events.emit({
      taskId: correctionTask.id,
      workflowId: baseTask.workflowId ?? undefined,
      type: "task.correction_requested",
      details: `Correction task ${correctionTask.id} created from ${baseTask.id}`,
      payload: {
        baseTaskId: baseTask.id,
        correctionTaskId: correctionTask.id,
        baseTaskStatus: baseTask.status,
      },
    });

    this.runtime.auditLog.record({
      actor: actor === "runtime" ? "runtime" : actor,
      action: "task.correction_request",
      target: correctionTask.id,
      outcome: "success",
      detail: `Created correction from base task ${baseTask.id}`,
    });

    return correctionTask;
  }

  private async ensureProbed(preferredAgentId: AgentId | null): Promise<void> {
    if (preferredAgentId && !this.registry.getProbe(preferredAgentId)) {
      await this.registry.probeAll(this.runtime, this.env);
      return;
    }
    if (this.registry.listProbes().length === 0) {
      await this.registry.probeAll(this.runtime, this.env);
    }
  }

  private buildPrompt(task: Task): string {
    const sections = [`Task: ${task.title}`];
    if (task.description.trim().length > 0) {
      sections.push(`Instructions:\n${task.description.trim()}`);
    }
    if (task.acceptanceCriteria.length > 0) {
      const list = task.acceptanceCriteria.map((c) => `- [${c.kind}] ${c.description}`).join("\n");
      sections.push(`Acceptance Criteria:\n${list}`);
    }
    return sanitizeUntrustedOutput(sections.join("\n\n"), 65_536).text;
  }
}
