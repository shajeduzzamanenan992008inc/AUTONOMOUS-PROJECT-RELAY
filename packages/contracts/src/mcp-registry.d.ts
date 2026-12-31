/**
 * packages/contracts/src/mcp-registry.ts
 * Single authoritative registry of the 9 canonical MCP tool contracts for AUTONOMOUS-PROJECT-RELAY.
 * Note: The operational MCP Server is planned for a later phase; this module defines contracts only.
 */
import { z } from "zod";
export type McpToolName = "submit_task" | "get_task_status" | "get_agent_report" | "get_code_diff" | "get_test_results" | "request_correction" | "get_task_history" | "list_authorized_projects" | "list_available_agents";
export type McpToolRiskLevel = "read" | "write" | "approval_gated";
export type McpToolErrorCode = "invalid_input" | "unauthorized_project" | "not_found" | "approval_required" | "policy_denied" | "runtime_not_ready" | "rate_limited" | "internal_error";
export interface McpToolContract<TInput extends z.ZodTypeAny = z.ZodTypeAny, TOutput extends z.ZodTypeAny = z.ZodTypeAny> {
    readonly name: McpToolName;
    readonly version: string;
    readonly description: string;
    readonly jsonSchemaFile: string;
    readonly legacyAliases: readonly string[];
    readonly inputSchema: TInput;
    readonly outputSchema: TOutput;
    readonly requiredFields: readonly string[];
    readonly optionalFields: readonly string[];
    readonly errorCodes: readonly McpToolErrorCode[];
    readonly authorization: {
        readonly requiresAuthenticatedMcpClient: true;
        readonly requiresAuthorizedProject: boolean;
        readonly scope: "read" | "write";
        readonly highRiskRequiresPerTaskApproval: boolean;
    };
    readonly riskLevel: McpToolRiskLevel;
}
export declare const zSubmitTaskInput: z.ZodObject<{
    projectId: z.ZodString;
    agentId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    mode: z.ZodEnum<{
        continuous_project: "continuous_project";
        task_completion: "task_completion";
    }>;
    title: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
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
    timeoutMs: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const zSubmitTaskOutput: z.ZodObject<{
    taskId: z.ZodString;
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
    requiresApproval: z.ZodBoolean;
}, z.core.$strip>;
export declare const zGetTaskStatusInput: z.ZodObject<{
    taskId: z.ZodString;
}, z.core.$strict>;
export declare const zGetTaskStatusOutput: z.ZodObject<{
    taskId: z.ZodString;
    projectId: z.ZodString;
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
    updatedAt: z.ZodString;
    riskLevel: z.ZodEnum<{
        read: "read";
        write: "write";
        destructive: "destructive";
        push: "push";
    }>;
}, z.core.$strip>;
export declare const zGetAgentReportInput: z.ZodObject<{
    taskId: z.ZodString;
}, z.core.$strict>;
export declare const zGetAgentReportOutput: z.ZodObject<{
    taskId: z.ZodString;
    logId: z.ZodString;
    stdoutSanitized: z.ZodString;
    stderrSanitized: z.ZodString;
    contentHash: z.ZodString;
    filesChanged: z.ZodArray<z.ZodString>;
    createdAt: z.ZodString;
}, z.core.$strip>;
export declare const zGetCodeDiffInput: z.ZodObject<{
    taskId: z.ZodString;
}, z.core.$strict>;
export declare const zGetCodeDiffOutput: z.ZodObject<{
    taskId: z.ZodString;
    hasDiff: z.ZodBoolean;
    diff: z.ZodOptional<z.ZodObject<{
        path: z.ZodString;
        sha256: z.ZodString;
        added: z.ZodNumber;
        removed: z.ZodNumber;
        unified: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const zGetTestResultsInput: z.ZodObject<{
    taskId: z.ZodString;
}, z.core.$strict>;
export declare const zGetTestResultsOutput: z.ZodObject<{
    taskId: z.ZodString;
    hasTestResults: z.ZodBoolean;
    testResults: z.ZodOptional<z.ZodObject<{
        total: z.ZodNumber;
        passed: z.ZodNumber;
        failed: z.ZodNumber;
        skipped: z.ZodNumber;
        durationMs: z.ZodNumber;
        raw: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const zRequestCorrectionInput: z.ZodObject<{
    baseTaskId: z.ZodString;
    title: z.ZodString;
    description: z.ZodString;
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
}, z.core.$strict>;
export declare const zRequestCorrectionOutput: z.ZodObject<{
    taskId: z.ZodString;
    baseTaskId: z.ZodString;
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
}, z.core.$strip>;
export declare const zGetTaskHistoryInput: z.ZodObject<{
    projectId: z.ZodString;
    limit: z.ZodDefault<z.ZodNumber>;
    cursor: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export declare const zGetTaskHistoryOutput: z.ZodObject<{
    tasks: z.ZodArray<z.ZodObject<{
        taskId: z.ZodString;
        projectId: z.ZodString;
        title: z.ZodString;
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
        riskLevel: z.ZodEnum<{
            read: "read";
            write: "write";
            destructive: "destructive";
            push: "push";
        }>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const zListAuthorizedProjectsInput: z.ZodObject<{
    includeRevoked: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strict>;
export declare const zListAuthorizedProjectsOutput: z.ZodObject<{
    projects: z.ZodArray<z.ZodObject<{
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
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const zListAvailableAgentsInput: z.ZodObject<{
    status: z.ZodOptional<z.ZodEnum<{
        probed: "probed";
        unsupported: "unsupported";
        not_installed: "not_installed";
        error: "error";
    }>>;
}, z.core.$strict>;
export declare const zListAvailableAgentsOutput: z.ZodObject<{
    agents: z.ZodArray<z.ZodObject<{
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
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const MCP_TOOL_NAMES: readonly McpToolName[];
export declare const MCP_TOOL_REGISTRY: Readonly<Record<McpToolName, McpToolContract>>;
export declare function getMcpToolMetadataList(): {
    name: McpToolName;
    version: string;
    description: string;
    jsonSchemaFile: string;
    legacyAliases: string[];
    requiredFields: string[];
    optionalFields: string[];
    errorCodes: McpToolErrorCode[];
    authorization: {
        readonly requiresAuthenticatedMcpClient: true;
        readonly requiresAuthorizedProject: boolean;
        readonly scope: "read" | "write";
        readonly highRiskRequiresPerTaskApproval: boolean;
    };
    riskLevel: McpToolRiskLevel;
}[];
//# sourceMappingURL=mcp-registry.d.ts.map