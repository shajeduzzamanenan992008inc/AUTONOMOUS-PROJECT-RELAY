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
export declare enum TaskStatus {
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
    Rejected = "rejected"
}
export declare enum TaskMode {
    ContinuousProject = "continuous_project",
    TaskCompletion = "task_completion"
}
export declare enum TaskRiskLevel {
    Read = "read",
    Write = "write",
    Destructive = "destructive",
    Push = "push"
}
export type AcceptanceCriterionKind = "exit_code_zero" | "tests_pass" | "diff_nonempty" | "file_exists" | "file_absent" | "pattern_in_log" | "custom";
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
    retryPolicy: {
        maxRetries: number;
        backoffMs: number;
        backoffFactor: number;
    };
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
    retryPolicy: {
        maxRetries: number;
        backoffMs: number;
        backoffFactor: number;
    };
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
    diff?: {
        path: string;
        sha256: string;
        added: number;
        removed: number;
        unified: string;
    };
    testResults?: TestResult;
    filesChanged: string[];
    metrics?: {
        peakMemoryMb?: number;
        outputBytes: number;
    };
}
/** Individual test suite / result. */
export interface TestResult {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
    durationMs: number;
    suites?: Array<{
        name: string;
        passed: number;
        failed: number;
        skipped: number;
    }>;
    raw?: string;
}
/** Classified failure reason. */
export interface TaskError {
    kind: "agent_crash" | "timeout" | "permission_denied" | "provider_unavailable" | "non_zero_exit" | "policy_denied" | "injection_detected" | "internal_error";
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
export declare enum WorkflowStatus {
    Planning = "planning",
    Active = "active",
    Paused = "paused",
    Completed = "completed",
    Cancelled = "cancelled"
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
    type: "task_status_changed" | "task_evidence_ready" | "task_requires_approval" | "agent_connected" | "agent_disconnected" | "task_cancelled" | "task_escalated" | "workflow_state_changed";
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
export type ContractType = "NewTask" | "Task" | "TaskResult" | "TaskEvidence" | "TaskError" | "AcceptanceCriterion" | "AgentInfo" | "AuthorizedProject" | "ApprovalRequest" | "ExecutionEvent" | "AuditEvent" | "Workflow";
/**
 * ---------------------------------------------------------------------------
 * 9. Version stamp
 * --------------------------------------------------------------------------- */
export declare const CONTRACTS_VERSION = "0.1.0";
/**
 * ---------------------------------------------------------------------------
 * 10. Zod-schemas — deliberately keep shapes simple to avoid oxc transformer bugs.
 *     These are the authoritative validation layer for any cross-boundary payload.
 *     Generated JSON Schemas live in packages/contracts/src/schemas/.
 * --------------------------------------------------------------------------- */
export declare const zAcceptanceCriterionKind: z.ZodEnum<{
    exit_code_zero: "exit_code_zero";
    tests_pass: "tests_pass";
    diff_nonempty: "diff_nonempty";
    file_exists: "file_exists";
    file_absent: "file_absent";
    pattern_in_log: "pattern_in_log";
    custom: "custom";
}>;
export declare const zAcceptanceCriterion: z.ZodObject<{
    id: z.ZodString;
    kind: z.ZodEnum<{
        exit_code_zero: "exit_code_zero";
        tests_pass: "tests_pass";
        diff_nonempty: "diff_nonempty";
        file_exists: "file_exists";
        file_absent: "file_absent";
        pattern_in_log: "pattern_in_log";
        custom: "custom";
    }>;
    params: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    description: z.ZodString;
}, z.core.$strip>;
export declare const zTaskStatus: z.ZodEnum<{
    created: "created";
    queued: "queued";
    blocked_waiting_deps: "blocked_waiting_deps";
    awaiting_approval: "awaiting_approval";
    dispatched: "dispatched";
    running: "running";
    collecting_evidence: "collecting_evidence";
    reviewing: "reviewing";
    completed: "completed";
    failed: "failed";
    cancelled: "cancelled";
    escalated: "escalated";
    rejected: "rejected";
}>;
export declare const zTaskMode: z.ZodEnum<{
    continuous_project: "continuous_project";
    task_completion: "task_completion";
}>;
export declare const zTaskRiskLevel: z.ZodEnum<{
    read: "read";
    write: "write";
    destructive: "destructive";
    push: "push";
}>;
export declare const zNewTask: z.ZodObject<{
    projectId: z.ZodString;
    agentId: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodNull]>;
    mode: z.ZodEnum<{
        continuous_project: "continuous_project";
        task_completion: "task_completion";
    }>;
    title: z.ZodString;
    description: z.ZodString;
    workingDir: z.ZodString;
    dependsOn: z.ZodDefault<z.ZodArray<z.ZodString>>;
    acceptanceCriteria: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        kind: z.ZodEnum<{
            exit_code_zero: "exit_code_zero";
            tests_pass: "tests_pass";
            diff_nonempty: "diff_nonempty";
            file_exists: "file_exists";
            file_absent: "file_absent";
            pattern_in_log: "pattern_in_log";
            custom: "custom";
        }>;
        params: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        description: z.ZodString;
    }, z.core.$strip>>>;
    riskLevel: z.ZodEnum<{
        read: "read";
        write: "write";
        destructive: "destructive";
        push: "push";
    }>;
    retryPolicy: z.ZodObject<{
        maxRetries: z.ZodNumber;
        backoffMs: z.ZodNumber;
        backoffFactor: z.ZodNumber;
    }, z.core.$strip>;
    timeoutMs: z.ZodOptional<z.ZodNumber>;
    descriptionSanitized: z.ZodBoolean;
}, z.core.$strip>;
export declare const zTask: z.ZodObject<{
    id: z.ZodString;
    workflowId: z.ZodOptional<z.ZodString>;
    projectId: z.ZodString;
    agentId: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodNull]>;
    mode: z.ZodEnum<{
        continuous_project: "continuous_project";
        task_completion: "task_completion";
    }>;
    title: z.ZodString;
    description: z.ZodString;
    workingDir: z.ZodString;
    dependsOn: z.ZodDefault<z.ZodArray<z.ZodString>>;
    acceptanceCriteria: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        kind: z.ZodEnum<{
            exit_code_zero: "exit_code_zero";
            tests_pass: "tests_pass";
            diff_nonempty: "diff_nonempty";
            file_exists: "file_exists";
            file_absent: "file_absent";
            pattern_in_log: "pattern_in_log";
            custom: "custom";
        }>;
        params: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        description: z.ZodString;
    }, z.core.$strip>>>;
    riskLevel: z.ZodEnum<{
        read: "read";
        write: "write";
        destructive: "destructive";
        push: "push";
    }>;
    retryPolicy: z.ZodObject<{
        maxRetries: z.ZodNumber;
        backoffMs: z.ZodNumber;
        backoffFactor: z.ZodNumber;
    }, z.core.$strip>;
    timeoutMs: z.ZodOptional<z.ZodNumber>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    status: z.ZodEnum<{
        created: "created";
        queued: "queued";
        blocked_waiting_deps: "blocked_waiting_deps";
        awaiting_approval: "awaiting_approval";
        dispatched: "dispatched";
        running: "running";
        collecting_evidence: "collecting_evidence";
        reviewing: "reviewing";
        completed: "completed";
        failed: "failed";
        cancelled: "cancelled";
        escalated: "escalated";
        rejected: "rejected";
    }>;
    attemptCount: z.ZodNumber;
    result: z.ZodOptional<z.ZodObject<{
        outcome: z.ZodEnum<{
            completed: "completed";
            failed: "failed";
            cancelled: "cancelled";
            escalated: "escalated";
            rejected: "rejected";
        }>;
        exitCode: z.ZodNumber;
        startedAt: z.ZodString;
        finishedAt: z.ZodString;
        durationMs: z.ZodNumber;
        evidence: z.ZodOptional<z.ZodObject<{
            logId: z.ZodString;
            diff: z.ZodOptional<z.ZodObject<{
                path: z.ZodString;
                sha256: z.ZodString;
                added: z.ZodNumber;
                removed: z.ZodNumber;
                unified: z.ZodString;
            }, z.core.$strip>>;
            testResults: z.ZodOptional<z.ZodObject<{
                total: z.ZodNumber;
                passed: z.ZodNumber;
                failed: z.ZodNumber;
                skipped: z.ZodNumber;
                durationMs: z.ZodNumber;
                suites: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    name: z.ZodString;
                    passed: z.ZodNumber;
                    failed: z.ZodNumber;
                    skipped: z.ZodNumber;
                }, z.core.$strip>>>;
                raw: z.ZodString;
            }, z.core.$strip>>;
            filesChanged: z.ZodDefault<z.ZodArray<z.ZodString>>;
            metrics: z.ZodOptional<z.ZodObject<{
                peakMemoryMb: z.ZodOptional<z.ZodNumber>;
                outputBytes: z.ZodNumber;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        failure: z.ZodOptional<z.ZodObject<{
            kind: z.ZodString;
            message: z.ZodString;
            classifiedAt: z.ZodString;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    approvedAt: z.ZodOptional<z.ZodString>;
    approvedBy: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const zTaskResult: z.ZodObject<{
    outcome: z.ZodEnum<{
        completed: "completed";
        failed: "failed";
        cancelled: "cancelled";
        escalated: "escalated";
        rejected: "rejected";
    }>;
    exitCode: z.ZodNumber;
    startedAt: z.ZodString;
    finishedAt: z.ZodString;
    durationMs: z.ZodNumber;
    evidence: z.ZodOptional<z.ZodObject<{
        logId: z.ZodString;
        diff: z.ZodOptional<z.ZodObject<{
            path: z.ZodString;
            sha256: z.ZodString;
            added: z.ZodNumber;
            removed: z.ZodNumber;
            unified: z.ZodString;
        }, z.core.$strip>>;
        testResults: z.ZodOptional<z.ZodObject<{
            total: z.ZodNumber;
            passed: z.ZodNumber;
            failed: z.ZodNumber;
            skipped: z.ZodNumber;
            durationMs: z.ZodNumber;
            suites: z.ZodOptional<z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                passed: z.ZodNumber;
                failed: z.ZodNumber;
                skipped: z.ZodNumber;
            }, z.core.$strip>>>;
            raw: z.ZodString;
        }, z.core.$strip>>;
        filesChanged: z.ZodDefault<z.ZodArray<z.ZodString>>;
        metrics: z.ZodOptional<z.ZodObject<{
            peakMemoryMb: z.ZodOptional<z.ZodNumber>;
            outputBytes: z.ZodNumber;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    failure: z.ZodOptional<z.ZodObject<{
        kind: z.ZodString;
        message: z.ZodString;
        classifiedAt: z.ZodString;
    }, z.core.$strip>>;
    approvedAt: z.ZodOptional<z.ZodString>;
    approvedBy: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const zAuthorizedProject: z.ZodObject<{
    id: z.ZodString;
    realpath: z.ZodString;
    displayName: z.ZodString;
    authorizedAt: z.ZodString;
    consentHash: z.ZodString;
    status: z.ZodEnum<{
        active: "active";
        suspended: "suspended";
        revoked: "revoked";
    }>;
    lastAccessedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const zAgentInfo: z.ZodObject<{
    id: z.ZodString;
    slug: z.ZodString;
    displayName: z.ZodString;
    binaryPath: z.ZodString;
    status: z.ZodEnum<{
        probed: "probed";
        unsupported: "unsupported";
        not_installed: "not_installed";
        error: "error";
    }>;
    capabilities: z.ZodOptional<z.ZodObject<{
        supportsDiff: z.ZodBoolean;
        supportsTestResults: z.ZodBoolean;
        supportsResume: z.ZodBoolean;
        supportsTimeout: z.ZodBoolean;
        maxOutputBytes: z.ZodNumber;
        version: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    lastProbedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const zWorkflowStatus: z.ZodEnum<{
    completed: "completed";
    cancelled: "cancelled";
    active: "active";
    planning: "planning";
    paused: "paused";
}>;
export declare const zWorkflow: z.ZodObject<{
    id: z.ZodString;
    projectId: z.ZodString;
    mode: z.ZodEnum<{
        continuous_project: "continuous_project";
        task_completion: "task_completion";
    }>;
    name: z.ZodString;
    status: z.ZodEnum<{
        completed: "completed";
        cancelled: "cancelled";
        active: "active";
        planning: "planning";
        paused: "paused";
    }>;
    taskOrder: z.ZodDefault<z.ZodArray<z.ZodString>>;
    currentIndex: z.ZodNumber;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, z.core.$strip>;
export declare const zExecutionEvent: z.ZodObject<{
    id: z.ZodString;
    taskId: z.ZodString;
    type: z.ZodEnum<{
        task_status_changed: "task_status_changed";
        task_evidence_ready: "task_evidence_ready";
        task_requires_approval: "task_requires_approval";
        agent_connected: "agent_connected";
        agent_disconnected: "agent_disconnected";
        task_cancelled: "task_cancelled";
        task_escalated: "task_escalated";
        workflow_state_changed: "workflow_state_changed";
    }>;
    from: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
        created: "created";
        queued: "queued";
        blocked_waiting_deps: "blocked_waiting_deps";
        awaiting_approval: "awaiting_approval";
        dispatched: "dispatched";
        running: "running";
        collecting_evidence: "collecting_evidence";
        reviewing: "reviewing";
        completed: "completed";
        failed: "failed";
        cancelled: "cancelled";
        escalated: "escalated";
        rejected: "rejected";
    }>>>;
    to: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
        created: "created";
        queued: "queued";
        blocked_waiting_deps: "blocked_waiting_deps";
        awaiting_approval: "awaiting_approval";
        dispatched: "dispatched";
        running: "running";
        collecting_evidence: "collecting_evidence";
        reviewing: "reviewing";
        completed: "completed";
        failed: "failed";
        cancelled: "cancelled";
        escalated: "escalated";
        rejected: "rejected";
    }>>>;
    details: z.ZodOptional<z.ZodString>;
    timestamp: z.ZodString;
}, z.core.$strip>;
export declare const zAuditEvent: z.ZodObject<{
    id: z.ZodString;
    actor: z.ZodEnum<{
        user: "user";
        mcp_client: "mcp_client";
        runtime: "runtime";
        system: "system";
    }>;
    action: z.ZodString;
    target: z.ZodString;
    outcome: z.ZodEnum<{
        success: "success";
        failure: "failure";
        denied: "denied";
    }>;
    detail: z.ZodOptional<z.ZodString>;
    timestamp: z.ZodString;
    contentHash: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const zApprovalRequest: z.ZodObject<{
    id: z.ZodString;
    taskId: z.ZodString;
    riskLevel: z.ZodEnum<{
        read: "read";
        write: "write";
        destructive: "destructive";
        push: "push";
    }>;
    requestedBy: z.ZodEnum<{
        user: "user";
        mcp_client: "mcp_client";
    }>;
    requestedAt: z.ZodString;
    expiresAt: z.ZodString;
    approved: z.ZodBoolean;
    approvedBy: z.ZodOptional<z.ZodString>;
    approvedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
/**
 * Helper: inference type from a Zod schema.
 */
export type ZodInferOf<T extends z.ZodTypeAny> = z.infer<T>;
/**
 * Inference sanity: add a new TypeScript interface + its Zod sibling above, then
 verify `ZodInferOf<typeof YourSchema>` compiles against the TS type.
 */
//# sourceMappingURL=contracts.d.ts.map