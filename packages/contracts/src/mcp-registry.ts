/**
 * packages/contracts/src/mcp-registry.ts
 * Single authoritative registry of the 9 canonical MCP tool contracts for AUTONOMOUS-PROJECT-RELAY.
 * Note: The operational MCP Server is planned for a later phase; this module defines contracts only.
 */

import { z } from "zod";
import {
  CONTRACTS_VERSION,
  zAcceptanceCriterion,
  zAgentInfo,
  zAuthorizedProject,
  zTaskMode,
  zTaskRiskLevel,
  zTaskStatus,
} from "./contracts.js";

export type McpToolName =
  | "submit_task"
  | "get_task_status"
  | "get_agent_report"
  | "get_code_diff"
  | "get_test_results"
  | "request_correction"
  | "get_task_history"
  | "list_authorized_projects"
  | "list_available_agents";

export type McpToolRiskLevel = "read" | "write" | "approval_gated";

export type McpToolErrorCode =
  | "invalid_input"
  | "unauthorized_project"
  | "not_found"
  | "approval_required"
  | "policy_denied"
  | "runtime_not_ready"
  | "rate_limited"
  | "internal_error";

export interface McpToolContract<
  TInput extends z.ZodTypeAny = z.ZodTypeAny,
  TOutput extends z.ZodTypeAny = z.ZodTypeAny,
> {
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

const zTaskIdString = z.string().regex(/^task_[a-z0-9-]+$/);
const zProjectIdString = z.string().regex(/^project_[a-z0-9-]+$/);
const zAgentIdString = z.string().regex(/^agent_[a-z0-9-]+$/);

export const zSubmitTaskInput = z
  .object({
    projectId: zProjectIdString,
    agentId: zAgentIdString.nullable().optional(),
    chatConnectionId: z
      .string()
      .regex(/^connection_[a-z0-9-]+$/)
      .optional(),
    promptId: z
      .string()
      .regex(/^prompt_[a-z0-9-]+$/)
      .optional(),
    promptVersion: z
      .string()
      .regex(/^[a-zA-Z0-9.-]+$/)
      .optional(),
    executionId: z
      .string()
      .regex(/^execution_[a-z0-9-]+$/)
      .optional(),
    mode: zTaskMode,
    title: z.string().min(1).max(200),
    description: z.string().max(2000).optional(),
    workingDir: z.string().min(1),
    dependsOn: z.array(zTaskIdString).default([]),
    acceptanceCriteria: z.array(zAcceptanceCriterion).default([]),
    riskLevel: zTaskRiskLevel,
    timeoutMs: z.number().int().positive().optional(),
  })
  .strict();

export const zSubmitTaskOutput = z.object({
  taskId: zTaskIdString,
  status: zTaskStatus,
  requiresApproval: z.boolean(),
});

export const zGetTaskStatusInput = z.object({ taskId: zTaskIdString }).strict();

export const zGetTaskStatusOutput = z.object({
  taskId: zTaskIdString,
  projectId: zProjectIdString,
  status: zTaskStatus,
  attemptCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
  riskLevel: zTaskRiskLevel,
});

export const zGetAgentReportInput = z.object({ taskId: zTaskIdString }).strict();

export const zGetAgentReportOutput = z.object({
  taskId: zTaskIdString,
  logId: z.string(),
  stdoutSanitized: z.string(),
  stderrSanitized: z.string(),
  contentHash: z.string(),
  filesChanged: z.array(z.string()),
  createdAt: z.string(),
});

export const zGetCodeDiffInput = z.object({ taskId: zTaskIdString }).strict();

export const zGetCodeDiffOutput = z.object({
  taskId: zTaskIdString,
  hasDiff: z.boolean(),
  diff: z
    .object({
      path: z.string(),
      sha256: z.string(),
      added: z.number().int().nonnegative(),
      removed: z.number().int().nonnegative(),
      unified: z.string(),
    })
    .optional(),
});

export const zGetTestResultsInput = z.object({ taskId: zTaskIdString }).strict();

export const zGetTestResultsOutput = z.object({
  taskId: zTaskIdString,
  hasTestResults: z.boolean(),
  testResults: z
    .object({
      total: z.number().int().nonnegative(),
      passed: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      skipped: z.number().int().nonnegative(),
      durationMs: z.number().nonnegative(),
      raw: z.string().optional(),
    })
    .optional(),
});

export const zRequestCorrectionInput = z
  .object({
    baseTaskId: zTaskIdString,
    title: z.string().min(1).max(200),
    description: z.string().max(2000),
    acceptanceCriteria: z.array(zAcceptanceCriterion).default([]),
  })
  .strict();

export const zRequestCorrectionOutput = z.object({
  taskId: zTaskIdString,
  baseTaskId: zTaskIdString,
  status: zTaskStatus,
});

export const zGetTaskHistoryInput = z
  .object({
    projectId: zProjectIdString,
    limit: z.number().int().min(1).max(200).default(50),
    cursor: zTaskIdString.nullable().optional(),
  })
  .strict();

export const zGetTaskHistoryOutput = z.object({
  tasks: z.array(
    z.object({
      taskId: zTaskIdString,
      projectId: zProjectIdString,
      title: z.string(),
      status: zTaskStatus,
      riskLevel: zTaskRiskLevel,
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
});

export const zListAuthorizedProjectsInput = z
  .object({
    includeRevoked: z.boolean().default(false),
  })
  .strict();

export const zListAuthorizedProjectsOutput = z.object({
  projects: z.array(zAuthorizedProject),
});

export const zListAvailableAgentsInput = z
  .object({
    status: z.enum(["probed", "unsupported", "not_installed", "error"]).optional(),
  })
  .strict();

export const zListAvailableAgentsOutput = z.object({
  agents: z.array(zAgentInfo),
});

export const MCP_TOOL_NAMES: readonly McpToolName[] = [
  "submit_task",
  "get_task_status",
  "get_agent_report",
  "get_code_diff",
  "get_test_results",
  "request_correction",
  "get_task_history",
  "list_authorized_projects",
  "list_available_agents",
] as const;

export const MCP_TOOL_REGISTRY: Readonly<Record<McpToolName, McpToolContract>> = {
  submit_task: {
    name: "submit_task",
    version: CONTRACTS_VERSION,
    description:
      "Submit a new bounded task targeting an explicitly authorized project directory. High-risk tasks (destructive, push) pause in awaiting_approval.",
    jsonSchemaFile: "SubmitTaskSchema.json",
    legacyAliases: [],
    inputSchema: zSubmitTaskInput,
    outputSchema: zSubmitTaskOutput,
    requiredFields: ["projectId", "mode", "title", "workingDir", "acceptanceCriteria", "riskLevel"],
    optionalFields: ["agentId", "description", "dependsOn", "timeoutMs"],
    errorCodes: [
      "invalid_input",
      "unauthorized_project",
      "approval_required",
      "policy_denied",
      "runtime_not_ready",
      "rate_limited",
      "internal_error",
    ],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "write",
      highRiskRequiresPerTaskApproval: true,
    },
    riskLevel: "approval_gated",
  },
  get_task_status: {
    name: "get_task_status",
    version: CONTRACTS_VERSION,
    description: "Retrieve current lifecycle status and retry attempt count for a task.",
    jsonSchemaFile: "GetTaskStatusSchema.json",
    legacyAliases: [],
    inputSchema: zGetTaskStatusInput,
    outputSchema: zGetTaskStatusOutput,
    requiredFields: ["taskId"],
    optionalFields: [],
    errorCodes: ["invalid_input", "not_found", "unauthorized_project", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  get_agent_report: {
    name: "get_agent_report",
    version: CONTRACTS_VERSION,
    description:
      "Retrieve the sanitized stdout/stderr evidence report and integrity hash for a task run.",
    jsonSchemaFile: "GetReportSchema.json",
    legacyAliases: ["get_report"],
    inputSchema: zGetAgentReportInput,
    outputSchema: zGetAgentReportOutput,
    requiredFields: ["taskId"],
    optionalFields: [],
    errorCodes: ["invalid_input", "not_found", "unauthorized_project", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  get_code_diff: {
    name: "get_code_diff",
    version: CONTRACTS_VERSION,
    description: "Retrieve the unified code diff captured as task evidence, if any.",
    jsonSchemaFile: "GetDiffSchema.json",
    legacyAliases: ["get_diff"],
    inputSchema: zGetCodeDiffInput,
    outputSchema: zGetCodeDiffOutput,
    requiredFields: ["taskId"],
    optionalFields: [],
    errorCodes: ["invalid_input", "not_found", "unauthorized_project", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  get_test_results: {
    name: "get_test_results",
    version: CONTRACTS_VERSION,
    description: "Retrieve structured test execution results collected for a task.",
    jsonSchemaFile: "GetTestResultsSchema.json",
    legacyAliases: [],
    inputSchema: zGetTestResultsInput,
    outputSchema: zGetTestResultsOutput,
    requiredFields: ["taskId"],
    optionalFields: [],
    errorCodes: ["invalid_input", "not_found", "unauthorized_project", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  request_correction: {
    name: "request_correction",
    version: CONTRACTS_VERSION,
    description:
      "Queue a follow-up correction task referencing a prior task within the same authorized project.",
    jsonSchemaFile: "RequestCorrectionSchema.json",
    legacyAliases: ["submit_correction"],
    inputSchema: zRequestCorrectionInput,
    outputSchema: zRequestCorrectionOutput,
    requiredFields: ["baseTaskId", "title", "description", "acceptanceCriteria"],
    optionalFields: [],
    errorCodes: [
      "invalid_input",
      "not_found",
      "unauthorized_project",
      "policy_denied",
      "runtime_not_ready",
      "rate_limited",
      "internal_error",
    ],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "write",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "write",
  },
  get_task_history: {
    name: "get_task_history",
    version: CONTRACTS_VERSION,
    description:
      "List historical tasks for an authorized project with optional limit and pagination cursor.",
    jsonSchemaFile: "GetTaskHistorySchema.json",
    legacyAliases: [],
    inputSchema: zGetTaskHistoryInput,
    outputSchema: zGetTaskHistoryOutput,
    requiredFields: ["projectId"],
    optionalFields: ["limit", "cursor"],
    errorCodes: ["invalid_input", "unauthorized_project", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: true,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  list_authorized_projects: {
    name: "list_authorized_projects",
    version: CONTRACTS_VERSION,
    description: "List project directories explicitly authorized by the user in the local runtime.",
    jsonSchemaFile: "ListAuthorizedProjectsSchema.json",
    legacyAliases: [],
    inputSchema: zListAuthorizedProjectsInput,
    outputSchema: zListAuthorizedProjectsOutput,
    requiredFields: [],
    optionalFields: ["includeRevoked"],
    errorCodes: ["invalid_input", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: false,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
  list_available_agents: {
    name: "list_available_agents",
    version: CONTRACTS_VERSION,
    description:
      "List probed local coding agents and their capability status (adapters planned for Phase 2).",
    jsonSchemaFile: "ListAvailableAgentsSchema.json",
    legacyAliases: [],
    inputSchema: zListAvailableAgentsInput,
    outputSchema: zListAvailableAgentsOutput,
    requiredFields: [],
    optionalFields: ["status"],
    errorCodes: ["invalid_input", "internal_error"],
    authorization: {
      requiresAuthenticatedMcpClient: true,
      requiresAuthorizedProject: false,
      scope: "read",
      highRiskRequiresPerTaskApproval: false,
    },
    riskLevel: "read",
  },
};

export function getMcpToolMetadataList() {
  return MCP_TOOL_NAMES.map((name) => {
    const tool = MCP_TOOL_REGISTRY[name];
    return {
      name: tool.name,
      version: tool.version,
      description: tool.description,
      jsonSchemaFile: tool.jsonSchemaFile,
      legacyAliases: [...tool.legacyAliases],
      requiredFields: [...tool.requiredFields],
      optionalFields: [...tool.optionalFields],
      errorCodes: [...tool.errorCodes],
      authorization: tool.authorization,
      riskLevel: tool.riskLevel,
    };
  });
}
