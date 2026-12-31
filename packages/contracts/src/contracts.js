/**
 * packages/contracts/src/contracts.ts
 * Authoritative shared contracts for AUTONOMOUS-PROJECT-RELAY.
 * Simplified Zod schemas to avoid oxc transformer parsing issues.
 */
import { z } from "zod";
/**
 * ---------------------------------------------------------------------------
 * 2. Task core types
 * --------------------------------------------------------------------------- */
export var TaskStatus;
(function (TaskStatus) {
    TaskStatus["Created"] = "created";
    TaskStatus["Queued"] = "queued";
    TaskStatus["BlockedWaitingDeps"] = "blocked_waiting_deps";
    TaskStatus["AwaitingApproval"] = "awaiting_approval";
    TaskStatus["Dispatched"] = "dispatched";
    TaskStatus["Running"] = "running";
    TaskStatus["CollectingEvidence"] = "collecting_evidence";
    TaskStatus["Reviewing"] = "reviewing";
    TaskStatus["Completed"] = "completed";
    TaskStatus["Failed"] = "failed";
    TaskStatus["Cancelled"] = "cancelled";
    TaskStatus["Escalated"] = "escalated";
    TaskStatus["Rejected"] = "rejected";
})(TaskStatus || (TaskStatus = {}));
export var TaskMode;
(function (TaskMode) {
    TaskMode["ContinuousProject"] = "continuous_project";
    TaskMode["TaskCompletion"] = "task_completion";
})(TaskMode || (TaskMode = {}));
export var TaskRiskLevel;
(function (TaskRiskLevel) {
    TaskRiskLevel["Read"] = "read";
    TaskRiskLevel["Write"] = "write";
    TaskRiskLevel["Destructive"] = "destructive";
    TaskRiskLevel["Push"] = "push";
})(TaskRiskLevel || (TaskRiskLevel = {}));
/**
 * ---------------------------------------------------------------------------
 * 5. Workflow types
 * --------------------------------------------------------------------------- */
export var WorkflowStatus;
(function (WorkflowStatus) {
    WorkflowStatus["Planning"] = "planning";
    WorkflowStatus["Active"] = "active";
    WorkflowStatus["Paused"] = "paused";
    WorkflowStatus["Completed"] = "completed";
    WorkflowStatus["Cancelled"] = "cancelled";
})(WorkflowStatus || (WorkflowStatus = {}));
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
                    .array(z.object({
                    name: z.string(),
                    passed: z.number(),
                    failed: z.number(),
                    skipped: z.number(),
                }))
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
                .array(z.object({
                name: z.string(),
                passed: z.number(),
                failed: z.number(),
                skipped: z.number(),
            }))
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
 * Inference sanity: add a new TypeScript interface + its Zod sibling above, then
 verify `ZodInferOf<typeof YourSchema>` compiles against the TS type.
 */
//# sourceMappingURL=contracts.js.map