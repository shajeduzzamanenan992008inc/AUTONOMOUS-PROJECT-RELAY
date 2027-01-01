import {
  TaskMode,
  TaskRiskLevel,
  TaskStatus,
  type AcceptanceCriterion,
  type AgentId,
  type ProjectId,
  type Task,
  type TaskId,
  type WorkflowId,
} from "@relay/contracts";
import { sanitizeUntrustedOutput, type LocalRuntime } from "@relay/local-runtime";
import type { CodingAgentAdapter, PipelineExecutionResult } from "@relay/agent-adapters";
import { detectExecutionMode, type ExecutionModeDetection } from "./execution-mode.js";
import type { NotificationService } from "./notifications.js";
import type { PromptRegistry } from "./prompts.js";
import type { CreateRequirementInput, Requirement, RequirementRegistry } from "./requirements.js";
import type { ReviewEngine, ReviewOutcome } from "./review.js";

export type OrchestratorStatus =
  | "idle"
  | "needs_clarification"
  | "running"
  | "paused"
  | "awaiting_approval"
  | "blocked"
  | "completed"
  | "cancelled"
  | "limit_reached";

export interface OrchestratorState {
  projectId: ProjectId;
  workflowId: string | null;
  mode: TaskMode;
  phase: string;
  status: OrchestratorStatus;
  instruction: string;
  activeTaskId: TaskId | null;
  plan: string[];
  checkpoint: {
    workingDir?: string;
    preferredAgentId?: AgentId | null;
    corrections: Record<string, number>;
    maxIterations?: number;
  };
  iterations: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskExecutor {
  executeTask(
    taskId: TaskId,
    options?: { preferredAgentId?: AgentId | null; actor?: "user" | "mcp_client" | "runtime" },
  ): Promise<PipelineExecutionResult>;
  requestCorrection(input: {
    baseTaskId: TaskId;
    title: string;
    description: string;
    acceptanceCriteria?: AcceptanceCriterion[];
    actor?: "user" | "mcp_client" | "runtime";
  }): Task;
}

export interface StartProjectInput {
  projectId: ProjectId;
  instruction: string;
  workingDir: string;
  /** Force a mode; when omitted the mode is detected from the instruction. */
  mode?: TaskMode;
  /** Initial project backlog; when omitted a single requirement is derived from the instruction. */
  requirements?: Array<Omit<CreateRequirementInput, "projectId">>;
  agentId?: AgentId | null;
  maxIterations?: number;
}

export interface OrchestratorStepResult {
  state: OrchestratorState;
  action:
    | "skipped"
    | "task_created"
    | "task_executed"
    | "awaiting_approval"
    | "correction_created"
    | "verified"
    | "requirement_blocked"
    | "project_completed"
    | "limit_reached"
    | "paused"
    | "blocked_by_dependencies";
  taskId?: TaskId;
  requirementId?: string;
  reviewOutcome?: ReviewOutcome;
}

export class OrchestratorError extends Error {
  public readonly code:
    | "not_found"
    | "invalid_state"
    | "authorization_denied"
    | "approval_required"
    | "validation_error";

  constructor(code: OrchestratorError["code"], message: string) {
    super(message);
    this.name = "OrchestratorError";
    this.code = code;
  }
}

export interface AutonomousOrchestratorOptions {
  runtime: LocalRuntime;
  executor: TaskExecutor;
  requirements: RequirementRegistry;
  reviews: ReviewEngine;
  prompts: PromptRegistry;
  notifications?: NotificationService;
  /** Maximum total loop iterations before the project pauses with limit_reached (default 100). */
  maxIterations?: number;
  /** Maximum correction attempts per requirement before blocking for human intervention (default 2). */
  maxCorrectionsPerRequirement?: number;
  /** Optional agent used for executing requirements (default: auto-select). */
  preferredAgentId?: AgentId | null;
}

interface OrchestratorRow {
  project_id: ProjectId;
  workflow_id: string | null;
  mode: TaskMode;
  phase: string;
  status: OrchestratorStatus;
  instruction: string;
  active_task_id: TaskId | null;
  plan_json: string;
  checkpoint_json: string;
  iterations: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function mapStateRow(row: OrchestratorRow): OrchestratorState {
  const checkpoint = JSON.parse(row.checkpoint_json) as Partial<OrchestratorState["checkpoint"]>;
  return {
    projectId: row.project_id,
    workflowId: row.workflow_id,
    mode: row.mode,
    phase: row.phase,
    status: row.status,
    instruction: row.instruction,
    activeTaskId: row.active_task_id,
    plan: JSON.parse(row.plan_json) as string[],
    checkpoint: {
      ...(checkpoint.workingDir ? { workingDir: checkpoint.workingDir } : {}),
      ...(checkpoint.preferredAgentId !== undefined
        ? { preferredAgentId: checkpoint.preferredAgentId }
        : {}),
      corrections: checkpoint.corrections ?? {},
      ...(typeof checkpoint.maxIterations === "number"
        ? { maxIterations: checkpoint.maxIterations }
        : {}),
    },
    iterations: Number(row.iterations),
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Persistent autonomous engineering loop:
 * analyze -> plan -> prompt -> dispatch -> evidence -> independent review -> correction -> next task -> verified completion.
 * Supports Continuous Project Mode and Task Completion Mode with pause/resume/cancel and bounded retries.
 */
export class AutonomousOrchestrator {
  private readonly runtime: LocalRuntime;
  private readonly executor: TaskExecutor;
  private readonly requirements: RequirementRegistry;
  private readonly reviews: ReviewEngine;
  private readonly prompts: PromptRegistry;
  private readonly notifications?: NotificationService;
  private readonly defaultMaxIterations: number;
  private readonly maxCorrections: number;
  private readonly preferredAgentId: AgentId | null;

  constructor(options: AutonomousOrchestratorOptions) {
    this.runtime = options.runtime;
    this.executor = options.executor;
    this.requirements = options.requirements;
    this.reviews = options.reviews;
    this.prompts = options.prompts;
    this.notifications = options.notifications;
    this.defaultMaxIterations = options.maxIterations ?? 100;
    this.maxCorrections = options.maxCorrectionsPerRequirement ?? 2;
    this.preferredAgentId = options.preferredAgentId ?? null;
  }

  public detectMode(instruction: string): ExecutionModeDetection {
    return detectExecutionMode(instruction);
  }

  public startProject(input: StartProjectInput): OrchestratorState {
    const instruction = sanitizeUntrustedOutput(input.instruction.trim(), 4_000).text;
    if (instruction.length === 0) {
      throw new OrchestratorError("validation_error", "Project instruction must not be empty");
    }

    const project = this.runtime.authorization.getProject(input.projectId);
    if (!project) {
      throw new OrchestratorError(
        "authorization_denied",
        `Project '${input.projectId}' is not authorized`,
      );
    }
    const access = this.runtime.authorization.verifyAccess(
      input.projectId,
      input.workingDir,
      "write",
    );
    if (!access.authorized || !access.resolvedRealpath) {
      throw new OrchestratorError(
        "authorization_denied",
        access.reason ?? "Working directory is not authorized for write access",
      );
    }

    const existing = this.getState(input.projectId);
    if (existing && existing.status === "running") {
      throw new OrchestratorError(
        "invalid_state",
        "An orchestrator run is already active for this project; pause or cancel it first",
      );
    }

    const detection = input.mode
      ? {
          mode: input.mode,
          reason: "Execution mode explicitly provided by caller",
          confidence: "high" as const,
          requiresClarification: false,
        }
      : detectExecutionMode(instruction);

    const createdAt = new Date().toISOString();

    if (detection.requiresClarification) {
      const state: OrchestratorState = {
        projectId: input.projectId,
        workflowId: existing?.workflowId ?? null,
        mode: detection.mode,
        phase: "analyze",
        status: "needs_clarification",
        instruction,
        activeTaskId: null,
        plan: existing?.plan ?? [],
        checkpoint: {
          workingDir: access.resolvedRealpath,
          corrections: {},
          ...(input.maxIterations !== undefined ? { maxIterations: input.maxIterations } : {}),
        },
        iterations: 0,
        lastError: `Clarification required: ${detection.reason}`,
        createdAt: existing?.createdAt ?? createdAt,
        updatedAt: createdAt,
      };
      this.persistState(state, input.maxIterations);
      this.audit(input.projectId, "orchestrator.needs_clarification", detection.reason);
      return state;
    }

    const backlog: Array<Omit<CreateRequirementInput, "projectId">> =
      input.requirements && input.requirements.length > 0
        ? input.requirements
        : [
            {
              title: instruction.slice(0, 120),
              description: instruction,
              category: "delivery",
              priority: 3,
              weight: 1,
              acceptanceCriteria: [
                {
                  id: "criterion_exit_zero",
                  kind: "exit_code_zero",
                  description: "Task execution exits with code 0",
                },
              ],
            },
          ];

    if (backlog.length === 0) {
      throw new OrchestratorError("validation_error", "Project backlog must not be empty");
    }

    const createdRequirementIds: string[] = [];
    const mode = detection.mode;
    const workflowName = `Autonomous run: ${instruction.slice(0, 80)}`;
    const workflow = this.runtime.engine.createWorkflow({
      projectId: input.projectId,
      mode,
      name: workflowName,
      taskOrder: [],
    });

    for (const item of backlog) {
      const requirement = this.requirements.createRequirement({
        ...item,
        projectId: input.projectId,
      });
      createdRequirementIds.push(requirement.id);
      this.requirements.updateRequirement(requirement.id, { implementationStatus: "PLANNED" });
    }

    const state: OrchestratorState = {
      projectId: input.projectId,
      workflowId: workflow.id,
      mode,
      phase: "plan",
      status: "running",
      instruction,
      activeTaskId: null,
      plan: createdRequirementIds,
      checkpoint: {
        workingDir: access.resolvedRealpath,
        preferredAgentId: input.agentId ?? this.preferredAgentId,
        corrections: {},
        ...(input.maxIterations !== undefined ? { maxIterations: input.maxIterations } : {}),
      },
      iterations: 0,
      lastError: null,
      createdAt,
      updatedAt: createdAt,
    };
    this.persistState(state, input.maxIterations);

    this.runtime.events.emit({
      workflowId: workflow.id,
      type: "workflow_state_changed",
      details: `Autonomous run started in mode '${mode}' with ${createdRequirementIds.length} requirement(s)`,
      payload: { projectId: input.projectId, mode, plan: createdRequirementIds },
    });
    this.audit(
      input.projectId,
      "orchestrator.start",
      `mode=${mode} requirements=${createdRequirementIds.length}`,
    );

    return state;
  }

  public getState(projectId: ProjectId): OrchestratorState | null {
    const row = this.runtime.database.db
      .prepare("SELECT * FROM orchestrator_state WHERE project_id = ?")
      .get(projectId) as OrchestratorRow | undefined;
    return row ? mapStateRow(row) : null;
  }

  public listStates(): OrchestratorState[] {
    const rows = this.runtime.database.db
      .prepare("SELECT * FROM orchestrator_state ORDER BY updated_at DESC")
      .all() as unknown as OrchestratorRow[];
    return rows.map(mapStateRow);
  }

  public pause(projectId: ProjectId, reason = "Paused by user"): OrchestratorState {
    const state = this.requireState(projectId);
    if (state.status !== "running" && state.status !== "awaiting_approval") {
      throw new OrchestratorError(
        "invalid_state",
        `Cannot pause orchestrator in status '${state.status}'`,
      );
    }
    const next: OrchestratorState = {
      ...state,
      status: "paused",
      lastError: reason,
      updatedAt: new Date().toISOString(),
    };
    this.persistState(next);
    this.audit(projectId, "orchestrator.pause", reason);
    return next;
  }

  public resume(projectId: ProjectId): OrchestratorState {
    const state = this.requireState(projectId);
    const resumable: OrchestratorStatus[] = [
      "paused",
      "awaiting_approval",
      "blocked",
      "limit_reached",
    ];
    if (!resumable.includes(state.status)) {
      throw new OrchestratorError(
        "invalid_state",
        `Cannot resume orchestrator in status '${state.status}'`,
      );
    }
    if (state.status === "awaiting_approval" && state.activeTaskId) {
      const task = this.runtime.engine.getTask(state.activeTaskId);
      if (task?.status === TaskStatus.AwaitingApproval) {
        throw new OrchestratorError(
          "approval_required",
          `Task '${state.activeTaskId}' still requires explicit approval before resuming`,
        );
      }
    }
    const next: OrchestratorState = {
      ...state,
      status: "running",
      phase: state.phase === "complete" ? "next_task" : state.phase,
      lastError: null,
      updatedAt: new Date().toISOString(),
    };
    this.persistState(next);
    this.audit(projectId, "orchestrator.resume", `phase=${next.phase}`);
    return next;
  }

  public cancel(projectId: ProjectId, reason = "Cancelled by user"): OrchestratorState {
    const state = this.requireState(projectId);
    if (state.activeTaskId) {
      const task = this.runtime.engine.getTask(state.activeTaskId);
      if (
        task &&
        ["queued", "blocked_waiting_deps", "awaiting_approval", "dispatched"].includes(task.status)
      ) {
        try {
          this.runtime.engine.cancelTask(task.id, reason);
        } catch {
          // Task may already be in a non-cancellable terminal state.
        }
      }
    }
    const next: OrchestratorState = {
      ...state,
      status: "cancelled",
      lastError: reason,
      updatedAt: new Date().toISOString(),
    };
    this.persistState(next);
    this.audit(projectId, "orchestrator.cancel", reason);
    return next;
  }

  /** Runs the loop until it stops, pauses, hits the iteration cap, or completes. */
  public async run(projectId: ProjectId, maxStepsThisCall = 100): Promise<OrchestratorState> {
    let state = this.requireState(projectId);
    let steps = 0;
    while (state.status === "running" && steps < maxStepsThisCall) {
      const result = await this.step(projectId);
      state = result.state;
      steps++;
    }
    return state;
  }

  /** Executes exactly one loop iteration. Useful for tests, dashboards and bounded workers. */
  public async step(projectId: ProjectId): Promise<OrchestratorStepResult> {
    let state = this.requireState(projectId);
    if (state.status !== "running") {
      return { state, action: "skipped" };
    }

    const maxIterations = this.getStoredMaxIterations(projectId) ?? this.defaultMaxIterations;
    if (state.iterations >= maxIterations) {
      state = this.setState(state, {
        status: "limit_reached",
        phase: "next_task",
        lastError: `Execution limit reached (${maxIterations} iterations); resume after review`,
      });
      await this.notifications?.notify({
        eventKey: `orchestrator:${projectId}:limit:${state.iterations}`,
        type: "stalled_execution",
        title: "PAUSED — EXECUTION LIMIT REACHED",
        body: `Project ${projectId} reached the configured ${maxIterations} iteration limit.`,
        projectId,
      });
      return { state, action: "limit_reached" };
    }

    const workingDir = state.checkpoint.workingDir;
    if (!workingDir) {
      throw new OrchestratorError("invalid_state", "Orchestrator checkpoint is missing workingDir");
    }

    const requirement = this.requirements.selectNextRequirement(projectId);
    if (!requirement) {
      const progress = this.requirements.computeProgress(projectId);
      const blocked = progress.counts.BLOCKED > 0;
      if (blocked) {
        state = this.setState(state, {
          status: "blocked",
          phase: "review",
          lastError: `${progress.counts.BLOCKED} requirement(s) are blocked and need human intervention`,
        });
        return { state, action: "requirement_blocked" };
      }
      state = this.setState(state, {
        status: "completed",
        phase: "complete",
        activeTaskId: null,
        lastError: null,
      });
      await this.notifications?.notify({
        eventKey: `project:${projectId}:completed:${state.workflowId ?? "run"}`,
        type: "project_completed",
        title: "SUCCESS — PROJECT COMPLETED",
        body: `Verified progress: ${progress.verifiedPercent}% (${progress.verifiedWeight}/${progress.requiredWeight} weight).\nRemaining requested tasks: ${progress.counts.VERIFIED < progress.totalRequirements ? progress.totalRequirements - progress.counts.VERIFIED : 0}`,
        projectId,
      });
      this.audit(projectId, "orchestrator.completed", `verified=${progress.verifiedPercent}%`);
      return { state, action: "project_completed" };
    }

    state = this.setState(state, { phase: "review", iterations: state.iterations + 1 });

    const task = this.getLatestTaskForRequirement(requirement);
    if (!task) {
      const created = this.createRequirementTask(state, requirement, workingDir);
      this.requirements.updateRequirement(requirement.id, {
        implementationStatus: "IN_PROGRESS",
        addTaskId: created.id,
      });
      this.appendWorkflowTask(state, created.id);
      state = this.setState(state, { activeTaskId: created.id, phase: "prompt" });
      this.audit(
        projectId,
        "orchestrator.task_created",
        `requirement=${requirement.id} task=${created.id}`,
      );
      return { state, action: "task_created", taskId: created.id, requirementId: requirement.id };
    }

    if (task.status === TaskStatus.AwaitingApproval) {
      state = this.setState(state, {
        status: "awaiting_approval",
        phase: "dispatch",
        activeTaskId: task.id,
        lastError: `Task ${task.id} requires explicit approval (risk=${task.riskLevel})`,
      });
      await this.notifications?.notify({
        eventKey: `approval:${task.id}`,
        type: "approval_required",
        title: "APPROVAL REQUIRED",
        body: `Task: ${task.title}\nRisk: ${task.riskLevel}`,
        projectId,
        taskId: task.id,
      });
      return {
        state,
        action: "awaiting_approval",
        taskId: task.id,
        requirementId: requirement.id,
      };
    }

    if (task.status === TaskStatus.Completed) {
      const decision = this.reviews.reviewWithLocalEvidence(task.id, requirement.id);
      if (decision.outcome === "PASS") {
        const corrections = { ...state.checkpoint.corrections };
        delete corrections[requirement.id];
        state = this.setState(state, {
          phase: "next_task",
          activeTaskId: null,
          checkpoint: { ...state.checkpoint, corrections },
        });
        this.audit(
          projectId,
          "orchestrator.requirement_verified",
          `requirement=${requirement.id} task=${task.id}`,
        );
        return {
          state,
          action: "verified",
          taskId: task.id,
          requirementId: requirement.id,
          reviewOutcome: decision.outcome,
        };
      }
      return await this.handleFailure(
        state,
        requirement,
        task,
        decision.outcome,
        decision.rationale,
      );
    }

    const failureStatuses: TaskStatus[] = [
      TaskStatus.Failed,
      TaskStatus.Escalated,
      TaskStatus.Rejected,
      TaskStatus.Cancelled,
    ];
    if (failureStatuses.includes(task.status)) {
      const reason =
        task.result?.failure?.message ??
        `Task ended in status '${task.status}' without verified completion`;
      const decision = this.reviews.reviewWithLocalEvidence(task.id, requirement.id);
      return await this.handleFailure(state, requirement, task, decision.outcome, reason);
    }

    if (
      task.status === TaskStatus.Queued ||
      task.status === TaskStatus.BlockedWaitingDeps ||
      task.status === TaskStatus.Dispatched
    ) {
      state = this.setState(state, { activeTaskId: task.id, phase: "dispatch" });
      const result = await this.executor.executeTask(task.id, {
        preferredAgentId: state.checkpoint.preferredAgentId ?? null,
        actor: "runtime",
      });
      const latest = this.runtime.engine.getTaskOrThrow(task.id);
      if (result.requiresApproval || latest.status === TaskStatus.AwaitingApproval) {
        state = this.setState(state, {
          status: "awaiting_approval",
          phase: "dispatch",
          activeTaskId: task.id,
          lastError: `Task ${task.id} requires explicit approval (risk=${latest.riskLevel})`,
        });
        await this.notifications?.notify({
          eventKey: `approval:${task.id}`,
          type: "approval_required",
          title: "APPROVAL REQUIRED",
          body: `Task: ${latest.title}\nRisk: ${latest.riskLevel}`,
          projectId,
          taskId: task.id,
        });
        return {
          state,
          action: "awaiting_approval",
          taskId: task.id,
          requirementId: requirement.id,
        };
      }
      if (result.blockedByDependencies || latest.status === TaskStatus.BlockedWaitingDeps) {
        state = this.setState(state, {
          status: "blocked",
          phase: "dispatch",
          lastError: `Task ${task.id} is blocked by unsatisfied dependencies`,
        });
        return {
          state,
          action: "blocked_by_dependencies",
          taskId: task.id,
          requirementId: requirement.id,
        };
      }
      state = this.setState(state, { phase: "evidence" });
      return {
        state,
        action: "task_executed",
        taskId: task.id,
        requirementId: requirement.id,
      };
    }

    // Any other in-flight state cannot be advanced synchronously; pause safely.
    state = this.setState(state, {
      phase: "review",
      activeTaskId: task.id,
    });
    return {
      state,
      action: "skipped",
      taskId: task.id,
      requirementId: requirement.id,
    };
  }

  private async handleFailure(
    state: OrchestratorState,
    requirement: Requirement,
    task: Task,
    reviewOutcome: ReviewOutcome,
    reason: string,
  ): Promise<OrchestratorStepResult> {
    const projectId = state.projectId;
    const corrections = { ...state.checkpoint.corrections };
    const used = corrections[requirement.id] ?? 0;

    if (used >= this.maxCorrections) {
      this.requirements.updateRequirement(requirement.id, {
        verificationStatus: "BLOCKED",
      });
      const next = this.setState(state, {
        status: "blocked",
        phase: "correct",
        lastError: `Correction cap reached for requirement '${requirement.title}' (${used}). ${sanitizeUntrustedOutput(reason, 300).text}`,
      });
      await this.notifications?.notify({
        eventKey: `orchestrator:${projectId}:blocked:${requirement.id}:${used}`,
        type: "task_failed",
        title: "ESCALATION — HUMAN INTERVENTION REQUIRED",
        body: `Requirement: ${requirement.title}\nCategory: correction cap reached (${used})\nDetail: ${sanitizeUntrustedOutput(reason, 500).text}`,
        projectId,
        taskId: task.id,
      });
      this.audit(
        projectId,
        "orchestrator.requirement_blocked",
        `requirement=${requirement.id} reason=${reason}`,
      );
      return {
        state: next,
        action: "requirement_blocked",
        taskId: task.id,
        requirementId: requirement.id,
        reviewOutcome,
      };
    }

    corrections[requirement.id] = used + 1;
    const failedCriteriaDetail = this.describeFailedEvidence(task);
    const correctionTask = this.executor.requestCorrection({
      baseTaskId: task.id,
      title: `Correction: ${requirement.title}`.slice(0, 200),
      description: [
        `Correction attempt ${used + 1}/${this.maxCorrections} for requirement: ${requirement.title}`,
        `Failure category: ${reviewOutcome}`,
        `Failure detail: ${sanitizeUntrustedOutput(reason, 1_500).text}`,
        failedCriteriaDetail ? `Evidence summary: ${failedCriteriaDetail}` : "",
        "Fix the reported problems and satisfy every acceptance criterion again.",
      ]
        .filter((line) => line.length > 0)
        .join("\n"),
      acceptanceCriteria: requirement.acceptanceCriteria,
      actor: "runtime",
    });
    this.prompts.recordForTask(this.runtime, correctionTask.id);
    this.requirements.updateRequirement(requirement.id, {
      implementationStatus: "IN_PROGRESS",
      addTaskId: correctionTask.id,
    });
    this.appendWorkflowTask(state, correctionTask.id);

    const next = this.setState(state, {
      phase: "correct",
      activeTaskId: correctionTask.id,
      checkpoint: { ...state.checkpoint, corrections },
      lastError: sanitizeUntrustedOutput(reason, 500).text,
    });
    this.audit(
      projectId,
      "orchestrator.correction_created",
      `requirement=${requirement.id} from=${task.id} correction=${correctionTask.id}`,
    );
    return {
      state: next,
      action: "correction_created",
      taskId: correctionTask.id,
      requirementId: requirement.id,
      reviewOutcome,
    };
  }

  private describeFailedEvidence(task: Task): string {
    const evidence = this.runtime.engine.getLatestEvidence(task.id);
    if (!evidence) {
      return "";
    }
    const files = evidence.evidence.filesChanged.slice(0, 10).join(", ");
    const tests = evidence.evidence.testResults;
    const testSummary = tests
      ? `tests passed=${tests.passed} failed=${tests.failed} total=${tests.total}`
      : "no test results";
    return `files=[${files}] ${testSummary} logId=${evidence.evidence.logId}`;
  }

  private createRequirementTask(
    state: OrchestratorState,
    requirement: Requirement,
    workingDir: string,
  ): Task {
    const criteria: AcceptanceCriterion[] =
      requirement.acceptanceCriteria.length > 0
        ? requirement.acceptanceCriteria
        : [
            {
              id: "criterion_exit_zero",
              kind: "exit_code_zero",
              description: "Task execution exits with code 0",
            },
          ];

    const description =
      requirement.description.trim().length > 0 ? requirement.description : requirement.title;

    let resolvedAgentId = state.checkpoint.preferredAgentId ?? null;
    if (!resolvedAgentId) {
      const bindings = this.runtime.routing
        .listBindings(state.projectId)
        .filter((binding) => Number(binding.enabled) === 1);
      if (bindings.length === 1) {
        const binding = bindings[0];
        if (
          binding.routing_policy === "exclusive" ||
          (binding.routing_policy === "manual_confirm" && state.status === "awaiting_approval")
        ) {
          resolvedAgentId = String(binding.agent_id) as AgentId;
        }
      }
    }

    const task = this.runtime.engine.createTask(
      {
        projectId: state.projectId,
        agentId: resolvedAgentId,
        mode: state.mode,
        title: requirement.title.slice(0, 200),
        description: `${description}\nRequirement ID: ${requirement.id}\nScope: ${requirement.scope}`,
        workingDir,
        dependsOn: [],
        acceptanceCriteria: criteria,
        riskLevel: TaskRiskLevel.Write,
        retryPolicy: this.runtime.config.defaultRetryPolicy,
        descriptionSanitized: true,
      },
      {
        workflowId: (state.workflowId ?? undefined) as WorkflowId | undefined,
        autoQueue: true,
        actor: "runtime",
      },
    );
    this.prompts.recordForTask(this.runtime, task.id);
    return task;
  }

  private getLatestTaskForRequirement(requirement: Requirement): Task | null {
    for (let i = requirement.taskIds.length - 1; i >= 0; i--) {
      const task = this.runtime.engine.getTask(requirement.taskIds[i] as TaskId);
      if (task) {
        return task;
      }
    }
    return null;
  }

  private appendWorkflowTask(state: OrchestratorState, taskId: TaskId): void {
    if (!state.workflowId) {
      return;
    }
    const workflow = state.workflowId
      ? this.runtime.engine.getWorkflow(state.workflowId as WorkflowId)
      : null;
    if (!workflow) {
      return;
    }
    if (workflow.taskOrder.includes(taskId)) {
      return;
    }
    const nextOrder = [...workflow.taskOrder, taskId];
    this.runtime.database.db
      .prepare("UPDATE workflows SET task_order_json = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(nextOrder), new Date().toISOString(), state.workflowId);
  }

  private requireState(projectId: ProjectId): OrchestratorState {
    const state = this.getState(projectId);
    if (!state) {
      throw new OrchestratorError(
        "not_found",
        `No orchestrator state exists for project '${projectId}'`,
      );
    }
    return state;
  }

  private setState(state: OrchestratorState, patch: Partial<OrchestratorState>): OrchestratorState {
    const next: OrchestratorState = {
      ...state,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persistState(next);
    return next;
  }

  private persistState(state: OrchestratorState, maxIterations?: number): void {
    const checkpoint = {
      ...state.checkpoint,
      ...(maxIterations !== undefined ? { maxIterations } : {}),
    };
    this.runtime.database.db
      .prepare(
        `INSERT INTO orchestrator_state
          (project_id, workflow_id, mode, phase, status, instruction, active_task_id, plan_json,
           checkpoint_json, iterations, last_error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id) DO UPDATE SET
           workflow_id = excluded.workflow_id,
           mode = excluded.mode,
           phase = excluded.phase,
           status = excluded.status,
           instruction = excluded.instruction,
           active_task_id = excluded.active_task_id,
           plan_json = excluded.plan_json,
           checkpoint_json = excluded.checkpoint_json,
           iterations = excluded.iterations,
           last_error = excluded.last_error,
           updated_at = excluded.updated_at`,
      )
      .run(
        state.projectId,
        state.workflowId,
        state.mode,
        state.phase,
        state.status,
        state.instruction,
        state.activeTaskId,
        JSON.stringify(state.plan),
        JSON.stringify(checkpoint),
        state.iterations,
        state.lastError,
        state.createdAt,
        state.updatedAt,
      );
  }

  private getStoredMaxIterations(projectId: ProjectId): number | undefined {
    const row = this.runtime.database.db
      .prepare("SELECT checkpoint_json FROM orchestrator_state WHERE project_id = ?")
      .get(projectId) as { checkpoint_json: string } | undefined;
    if (!row) {
      return undefined;
    }
    const parsed = JSON.parse(row.checkpoint_json) as { maxIterations?: number };
    return typeof parsed.maxIterations === "number" && parsed.maxIterations > 0
      ? parsed.maxIterations
      : undefined;
  }

  private audit(projectId: ProjectId, action: string, detail: string): void {
    try {
      this.runtime.auditLog.record({
        actor: "runtime",
        action,
        target: projectId,
        outcome:
          action.includes("blocked") || action.includes("needs_clarification")
            ? "failure"
            : "success",
        detail: sanitizeUntrustedOutput(detail, 512).text,
      });
    } catch {
      // Audit failure must not break orchestration.
    }
  }
}

/** Optional helper used by adapters/CLI code to describe the active agent set. */
export function isAdapterSelectable(adapter: CodingAgentAdapter | null): boolean {
  return adapter !== null;
}
