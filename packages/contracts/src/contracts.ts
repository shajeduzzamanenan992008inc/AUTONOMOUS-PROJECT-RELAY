/**
 * packages/contracts/src/contracts.ts
 * Authoritative shared contracts for AUTONOMOUS-PROJECT-RELAY.
 * Simplified Zod schemas to avoid oxc transformer parsing issues.
 */

import { z } from "zod";

/**
 * ---------------------------------------------------------------------------
 * 1. Core identifiers & timestamps
 * --------------------------------------------------------------------------- */

export type TaskId = `task_${string}`;
export type ProjectId = `project_${string}`;
export type AgentId = `agent_${string}`;
export type WorkflowId = `workflow_${string}`;
export type AcceptanceCriterionId = `criterion_${string}`;

export type ISODateString = string;

/**
 * ---------------------------------------------------------------------------
 * 2. Task core types
 * --------------------------------------------------------------------------- */

export enum TaskStatus {
  Created = "created",
  Queued = "queued",
  BlockedWaitingDeps = "blocked_waiting_deps",
  AwaitingApproval = "awaiting_approval",
  Dispatched = "dispatched",
  Running = "running",
  CollectingEvidence = "collecting_evidence",
  Reviewing = "reviewing",
  Completed = "completed",
  Failed = "failed",
  Cancelled = "cancelled",
  Escalated = "escalated",
  Rejected = "rejected",
}

export enum TaskMode {
  ContinuousProject = "continuous_project",
  TaskCompletion = "task_completion",
}

export enum TaskRiskLevel {
  Read = "read",
  Write = "write",
  Destructive = "destructive",
  Push = "push",
}

export type AcceptanceCriterionKind =
  | "exit_code_zero"
  | "tests_pass"
  | "diff_nonempty"
  | "file_exists"
  | "file_absent"
  | "pattern_in_log"
  | "custom";

/** A single acceptance criterion declared by the planner. */
export interface AcceptanceCriterion {
  id: string;
  kind: AcceptanceCriterionKind;
  params?: Record<string, unknown>;
  description: string;
}

/** A new task before it enters the engine. */
export interface NewTask {
  projectId: ProjectId;
  agentId: AgentId | null;
  mode: TaskMode;
  title: string;
  description: string;
  workingDir: string;
  dependsOn: TaskId[];
  acceptanceCriteria: AcceptanceCriterion[];
  riskLevel: TaskRiskLevel;
  retryPolicy: { maxRetries: number; backoffMs: number; backoffFactor: number };
  timeoutMs?: number;
  descriptionSanitized: boolean;
}

/** The full task as stored in the runtime. */
export interface Task {
  id: TaskId;
  workflowId: WorkflowId | null;
  projectId: ProjectId;
  agentId: AgentId | null;
  mode: TaskMode;
  title: string;
  description: string;
  workingDir: string;
  dependsOn: TaskId[];
  acceptanceCriteria: AcceptanceCriterion[];
  riskLevel: TaskRiskLevel;
  retryPolicy: { maxRetries: number; backoffMs: number; backoffFactor: number };
  timeoutMs?: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  status: TaskStatus;
  attemptCount: number;
  result?: TaskResult;
  approvedAt?: ISODateString;
  approvedBy?: string;
}

/** Task result / execution outcome. */
export interface TaskResult {
  outcome: "completed" | "failed" | "cancelled" | "escalated" | "rejected";
  exitCode: number | null;
  startedAt: ISODateString;
  finishedAt: ISODateString;
  durationMs: number;
  evidence: TaskEvidence;
  failure?: TaskError;
}

/** Evidence collected from a task run. */
export interface TaskEvidence {
  logId: string;
  diff?: { path: string; sha256: string; added: number; removed: number; unified: string };
  testResults?: TestResult;
  filesChanged: string[];
  metrics?: { peakMemoryMb?: number; outputBytes: number };
}

/** Individual test suite / result. */
export interface TestResult {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  suites?: Array<{ name: string; passed: number; failed: number; skipped: number }>;
  raw?: string;
}

/** Classified failure reason. */
export interface TaskError {
  kind:
    | "agent_crash"
    | "timeout"
    | "permission_denied"
    | "provider_unavailable"
    | "non_zero_exit"
    | "policy_denied"
    | "injection_detected"
    | "internal_error";
  message: string;
  classifiedAt: ISODateString;
}

/**
 * ---------------------------------------------------------------------------
 * 3. Project & authorization types
 * --------------------------------------------------------------------------- */

export interface AuthorizedProject {
  id: ProjectId;
  realpath: string;
  displayName: string;
  authorizedAt: ISODateString;
  consentHash: string;
  status: "active" | "suspended" | "revoked";
  lastAccessedAt?: ISODateString;
}

export interface ProjectAuthorization {
  path: string;
  consentHash: string;
  allowedOps: ("read" | "write" | "exec")[];
  argAllowlist?: string[];
  derivedRealpath?: string;
}

/**
 * ---------------------------------------------------------------------------
 * 4. Agent types
 * --------------------------------------------------------------------------- */

export interface AgentCapability {
  supportsDiff: boolean;
  supportsTestResults: boolean;
  supportsResume: boolean;
  supportsTimeout: boolean;
  maxOutputBytes: number;
  version?: string;
}

export interface AgentInfo {
  id: AgentId;
  slug: string;
  displayName: string;
  binaryPath: string;
  status: "probed" | "unsupported" | "not_installed" | "error";
  capabilities?: AgentCapability;
  lastProbedAt?: ISODateString;
}

/**
 * ---------------------------------------------------------------------------
 * 5. Workflow types
 * --------------------------------------------------------------------------- */

export enum WorkflowStatus {
  Planning = "planning",
  Active = "active",
  Paused = "paused",
  Completed = "completed",
  Cancelled = "cancelled",
}

export interface WorkflowStep {
  taskId: TaskId;
  index: number;
  dependsOn?: TaskId;
}

export interface Workflow {
  id: WorkflowId;
  projectId: ProjectId;
  mode: TaskMode;
  name: string;
  status: WorkflowStatus;
  taskOrder: TaskId[];
  currentIndex: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * ---------------------------------------------------------------------------
 * 6. Execution event & audit types
 * --------------------------------------------------------------------------- */

export interface ExecutionEvent {
  id: string;
  taskId: TaskId;
  type:
    | "task_status_changed"
    | "task_evidence_ready"
    | "task_requires_approval"
    | "agent_connected"
    | "agent_disconnected"
    | "task_cancelled"
    | "task_escalated"
    | "workflow_state_changed";
  from?: TaskStatus;
  to?: TaskStatus;
  details?: string;
  timestamp: ISODateString;
}

export interface AuditEvent {
  id: string;
  actor: "user" | "mcp_client" | "runtime" | "system";
  action: string;
  target: TaskId | ProjectId | AgentId | string;
  outcome: "success" | "failure" | "denied";
  detail?: string;
  timestamp: ISODateString;
  contentHash?: string;
}

/**
 * ---------------------------------------------------------------------------
 * 7. Approval types
 * --------------------------------------------------------------------------- */

export interface ApprovalRequest {
  id: string;
  taskId: TaskId;
  riskLevel: TaskRiskLevel;
  requestedBy: "user" | "mcp_client";
  requestedAt: ISODateString;
  expiresAt: ISODateString;
  approved: boolean;
  approvedBy?: string;
  approvedAt?: ISODateString;
}

/**
 * ---------------------------------------------------------------------------
 * 8. Export type union for tool payload validation
 * --------------------------------------------------------------------------- */

export type ContractType =
  | "NewTask"
  | "Task"
  | "TaskResult"
  | "TaskEvidence"
  | "TaskError"
  | "AcceptanceCriterion"
  | "AgentInfo"
  | "AuthorizedProject"
  | "ApprovalRequest"
  | "ExecutionEvent"
  | "AuditEvent"
  | "Workflow";

/**
 * ---------------------------------------------------------------------------
 * 9. Version stamp
 * --------------------------------------------------------------------------- */

export const CONTRACTS_VERSION = "0.1.0";

/**
 * ---------------------------------------------------------------------------
 * 10. Zod-schemas — deliberately keep shapes simple to avoid oxc transformer bugs.
 *     These are the authoritative validation layer for any cross-boundary payload.
 *     Generated JSON Schemas live in packages/contracts/src/schemas/.
 * --------------------------------------------------------------------------- */

export const zAcceptanceCriterionKind = z.enum([
  "exit_code_zero",
  "tests_pass",
  "diff_nonempty",
  "file_exists",
  "file_absent",
  "pattern_in_log",
  "custom",
]);

export const zAcceptanceCriterion = z.object({
  id: z.string(),
  kind: zAcceptanceCriterionKind,
  params: z.record(z.string(), z.unknown()).optional(),
  description: z.string(),
});

export const zTaskStatus = z.enum([
  "created",
  "queued",
  "blocked_waiting_deps",
  "awaiting_approval",
  "dispatched",
  "running",
  "collecting_evidence",
  "reviewing",
  "completed",
  "failed",
  "cancelled",
  "escalated",
  "rejected",
]);

export const zTaskMode = z.enum(["continuous_project", "task_completion"]);

export const zTaskRiskLevel = z.enum(["read", "write", "destructive", "push"]);

export const zNewTask = z.object({
  projectId: z.string(),
  agentId: z.string().optional().or(z.null()),
  mode: zTaskMode,
  title: z.string(),
  description: z.string(),
  workingDir: z.string(),
  dependsOn: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(zAcceptanceCriterion).default([]),
  riskLevel: zTaskRiskLevel,
  retryPolicy: z.object({
    maxRetries: z.number(),
    backoffMs: z.number(),
    backoffFactor: z.number(),
  }),
  timeoutMs: z.number().optional(),
  descriptionSanitized: z.boolean(),
});

export const zTask = z.object({
  id: z.string(),
  workflowId: z.string().optional(),
  projectId: z.string(),
  agentId: z.string().optional().or(z.null()),
  mode: zTaskMode,
  title: z.string(),
  description: z.string(),
  workingDir: z.string(),
  dependsOn: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(zAcceptanceCriterion).default([]),
  riskLevel: zTaskRiskLevel,
  retryPolicy: z.object({
    maxRetries: z.number(),
    backoffMs: z.number(),
    backoffFactor: z.number(),
  }),
  timeoutMs: z.number().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: zTaskStatus,
  attemptCount: z.number(),
  result: z
    .object({
      outcome: z.enum(["completed", "failed", "cancelled", "escalated", "rejected"]),
      exitCode: z.number(),
      startedAt: z.string(),
      finishedAt: z.string(),
      durationMs: z.number(),
      evidence: z
        .object({
          logId: z.string(),
          diff: z
            .object({
              path: z.string(),
              sha256: z.string(),
              added: z.number(),
              removed: z.number(),
              unified: z.string(),
            })
            .optional(),
          testResults: z
            .object({
              total: z.number(),
              passed: z.number(),
              failed: z.number(),
              skipped: z.number(),
              durationMs: z.number(),
              suites: z
                .array(
                  z.object({
                    name: z.string(),
                    passed: z.number(),
                    failed: z.number(),
                    skipped: z.number(),
                  }),
                )
                .optional(),
              raw: z.string(),
            })
            .optional(),
          filesChanged: z.array(z.string()).default([]),
          metrics: z
            .object({
              peakMemoryMb: z.number().optional(),
              outputBytes: z.number(),
            })
            .optional(),
        })
        .optional(),
      failure: z
        .object({
          kind: z.string(),
          message: z.string(),
          classifiedAt: z.string(),
        })
        .optional(),
    })
    .optional(),
  approvedAt: z.string().optional(),
  approvedBy: z.string().optional(),
});

export const zTaskResult = z.object({
  outcome: z.enum(["completed", "failed", "cancelled", "escalated", "rejected"]),
  exitCode: z.number(),
  startedAt: z.string(),
  finishedAt: z.string(),
  durationMs: z.number(),
  evidence: z
    .object({
      logId: z.string(),
      diff: z
        .object({
          path: z.string(),
          sha256: z.string(),
          added: z.number(),
          removed: z.number(),
          unified: z.string(),
        })
        .optional(),
      testResults: z
        .object({
          total: z.number(),
          passed: z.number(),
          failed: z.number(),
          skipped: z.number(),
          durationMs: z.number(),
          suites: z
            .array(
              z.object({
                name: z.string(),
                passed: z.number(),
                failed: z.number(),
                skipped: z.number(),
              }),
            )
            .optional(),
          raw: z.string(),
        })
        .optional(),
      filesChanged: z.array(z.string()).default([]),
      metrics: z
        .object({
          peakMemoryMb: z.number().optional(),
          outputBytes: z.number(),
        })
        .optional(),
    })
    .optional(),
  failure: z
    .object({
      kind: z.string(),
      message: z.string(),
      classifiedAt: z.string(),
    })
    .optional(),
  approvedAt: z.string().optional(),
  approvedBy: z.string().optional(),
});

export const zAuthorizedProject = z.object({
  id: z.string(),
  realpath: z.string(),
  displayName: z.string(),
  authorizedAt: z.string(),
  consentHash: z.string(),
  status: z.enum(["active", "suspended", "revoked"]),
  lastAccessedAt: z.string().optional(),
});

export const zAgentInfo = z.object({
  id: z.string(),
  slug: z.string(),
  displayName: z.string(),
  binaryPath: z.string(),
  status: z.enum(["probed", "unsupported", "not_installed", "error"]),
  capabilities: z
    .object({
      supportsDiff: z.boolean(),
      supportsTestResults: z.boolean(),
      supportsResume: z.boolean(),
      supportsTimeout: z.boolean(),
      maxOutputBytes: z.number(),
      version: z.string().optional(),
    })
    .optional(),
  lastProbedAt: z.string().optional(),
});

export const zWorkflowStatus = z.enum(["planning", "active", "paused", "completed", "cancelled"]);

export const zWorkflow = z.object({
  id: z.string(),
  projectId: z.string(),
  mode: zTaskMode,
  name: z.string(),
  status: zWorkflowStatus,
  taskOrder: z.array(z.string()).default([]),
  currentIndex: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const zExecutionEvent = z.object({
  id: z.string(),
  taskId: z.string(),
  type: z.enum([
    "task_status_changed",
    "task_evidence_ready",
    "task_requires_approval",
    "agent_connected",
    "agent_disconnected",
    "task_cancelled",
    "task_escalated",
    "workflow_state_changed",
  ]),
  from: zTaskStatus.nullish(),
  to: zTaskStatus.nullish(),
  details: z.string().optional(),
  timestamp: z.string(),
});

export const zAuditEvent = z.object({
  id: z.string(),
  actor: z.enum(["user", "mcp_client", "runtime", "system"]),
  action: z.string(),
  target: z.string(),
  outcome: z.enum(["success", "failure", "denied"]),
  detail: z.string().optional(),
  timestamp: z.string(),
  contentHash: z.string().optional(),
});

export const zApprovalRequest = z.object({
  id: z.string(),
  taskId: z.string(),
  riskLevel: zTaskRiskLevel,
  requestedBy: z.enum(["user", "mcp_client"]),
  requestedAt: z.string(),
  expiresAt: z.string(),
  approved: z.boolean(),
  approvedBy: z.string().optional(),
  approvedAt: z.string().optional(),
});

/**
 * Helper: inference type from a Zod schema.
 */
export type ZodInferOf<T extends z.ZodTypeAny> = z.infer<T>;

/**
 * Inference sanity: add a new TypeScript interface + its Zod sibling above, then
 verify `ZodInferOf<typeof YourSchema>` compiles against the TS type.
 */
