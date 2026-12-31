/**
 * packages/contracts/tests/contract.test.ts
 * Unit tests for contract validation using Zod and JSON Schema consistency.
 *
 * Run with: npm run test --workspace=@relay/contracts
 * or from root: npm test
 */

import { describe, it, expect } from "vitest";
import type { z } from "zod";
import {
  TaskStatus,
  TaskMode,
  TaskRiskLevel,
  zNewTask,
  zTaskStatus,
  zTaskMode,
  zTaskRiskLevel,
  zAcceptanceCriterion,
  zAcceptanceCriterionKind,
  zAuthorizedProject,
  zAgentInfo,
  zWorkflow,
  zExecutionEvent,
  zAuditEvent,
  zApprovalRequest,
} from "../src/contracts.js";
import { MCP_TOOL_NAMES, MCP_TOOL_REGISTRY, getMcpToolMetadataList } from "../src/index.js";
import type {
  NewTask,
  AcceptanceCriterion,
  AcceptanceCriterionKind,
  AuthorizedProject,
} from "../src/contracts.js";

import newTaskSchema from "../src/schemas/NewTaskSchema.json" with { type: "json" };
import submitTaskSchema from "../src/schemas/SubmitTaskSchema.json" with { type: "json" };
import getTaskStatusSchema from "../src/schemas/GetTaskStatusSchema.json" with { type: "json" };
import getReportSchema from "../src/schemas/GetReportSchema.json" with { type: "json" };
import getDiffSchema from "../src/schemas/GetDiffSchema.json" with { type: "json" };
import getTestResultsSchema from "../src/schemas/GetTestResultsSchema.json" with { type: "json" };
import requestCorrectionSchema from "../src/schemas/RequestCorrectionSchema.json" with { type: "json" };
import getTaskHistorySchema from "../src/schemas/GetTaskHistorySchema.json" with { type: "json" };
import listAuthorizedProjectsSchema from "../src/schemas/ListAuthorizedProjectsSchema.json" with { type: "json" };
import listAvailableAgentsSchema from "../src/schemas/ListAvailableAgentsSchema.json" with { type: "json" };

describe("Zod schema: NewTask", () => {
  const validNewTask: NewTask = {
    projectId: "project_abc123",
    mode: TaskMode.ContinuousProject,
    title: "Implement login feature",
    workingDir: "C:/projects/relay-test",
    dependsOn: [],
    acceptanceCriteria: [
      { id: "criterion_1", kind: "exit_code_zero", description: "Agent exits with code 0" },
    ],
    riskLevel: TaskRiskLevel.Read,
    retryPolicy: { maxRetries: 2, backoffMs: 30000, backoffFactor: 2 },
    timeoutMs: 300000,
    descriptionSanitized: true,
    agentId: null,
    description: "User wants login functionality",
  };

  it("should validate a valid NewTask payload", () => {
    const result = zNewTask.safeParse(validNewTask);
    expect(result.success).toBe(true);
    if (result.success) {
      const inferred: z.infer<typeof zNewTask> = result.data;
      expect(inferred.projectId).toBe("project_abc123");
      expect(inferred.mode).toBe("continuous_project");
    }
  });

  it("should reject missing required fields", () => {
    const incomplete = { projectId: "project_abc123" as const };
    const result = zNewTask.safeParse(incomplete);
    expect(result.success).toBe(false);
  });

  it("should reject invalid mode", () => {
    const badMode = { ...validNewTask, mode: "invalid_mode" as const };
    const result = zNewTask.safeParse(badMode);
    expect(result.success).toBe(false);
  });
});

describe("Zod schema: Task status enum", () => {
  it("should accept all valid TaskStatus values", () => {
    const validStatuses: TaskStatus[] = [
      TaskStatus.Created,
      TaskStatus.Queued,
      TaskStatus.BlockedWaitingDeps,
      TaskStatus.AwaitingApproval,
      TaskStatus.Dispatched,
      TaskStatus.Running,
      TaskStatus.CollectingEvidence,
      TaskStatus.Reviewing,
      TaskStatus.Completed,
      TaskStatus.Failed,
      TaskStatus.Cancelled,
      TaskStatus.Escalated,
      TaskStatus.Rejected,
    ];
    for (const s of validStatuses) {
      const result = zTaskStatus.safeParse(s);
      expect(result.success).toBe(true);
      expect(result.data).toBe(s);
    }
  });

  it("should reject invalid status", () => {
    const result = zTaskStatus.safeParse("invalid_status" as any);
    expect(result.success).toBe(false);
  });
});

describe("Zod schema: TaskMode enum", () => {
  it("should accept both valid modes", () => {
    const result1 = zTaskMode.safeParse("continuous_project");
    const result2 = zTaskMode.safeParse("task_completion");
    expect(result1.success).toBe(true);
    expect(result2.success).toBe(true);
  });
});

describe("Zod schema: AcceptanceCriterion", () => {
  it("should validate a valid AcceptanceCriterion", () => {
    const valid: AcceptanceCriterion = {
      id: "criterion_1",
      kind: "exit_code_zero",
      description: "Agent exits with code 0",
    };
    const result = zAcceptanceCriterion.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.kind).toBe("exit_code_zero");
      expect(result.data.description).toBe("Agent exits with code 0");
    }
  });

  it("should reject invalid kind", () => {
    const result = zAcceptanceCriterion.safeParse({
      id: "criterion_1",
      kind: "invalid_kind",
      description: "desc",
    } as any);
    expect(result.success).toBe(false);
  });

  it("should accept all valid AcceptanceCriterionKind values", () => {
    const kinds: AcceptanceCriterionKind[] = [
      "exit_code_zero",
      "tests_pass",
      "diff_nonempty",
      "file_exists",
      "file_absent",
      "pattern_in_log",
      "custom",
    ];
    for (const kind of kinds) {
      const result = zAcceptanceCriterion.safeParse({
        id: "criterion_1",
        kind,
        description: `Verify ${kind}`,
      });
      expect(result.success).toBe(true);
    }
  });
});

describe("Zod schema: AuthorizedProject", () => {
  const validProject: AuthorizedProject = {
    id: "project_demo",
    realpath: "C:/projects/relay-demo",
    displayName: "Relay Demo",
    authorizedAt: "2026-12-31T00:00:00.000Z",
    consentHash: "sha256:abc123",
    status: "active",
  };

  it("should validate a valid AuthorizedProject", () => {
    const result = zAuthorizedProject.safeParse(validProject);
    expect(result.success).toBe(true);
  });

  it("should accept active, suspended, and revoked statuses", () => {
    for (const status of ["active", "suspended", "revoked"] as const) {
      expect(zAuthorizedProject.safeParse({ ...validProject, status }).success).toBe(true);
    }
  });

  it("should reject invalid project authorization status", () => {
    expect(zAuthorizedProject.safeParse({ ...validProject, status: "pending" }).success).toBe(
      false,
    );
  });

  it("should reject missing consentHash or realpath", () => {
    const { consentHash: _consentHash, ...withoutHash } = validProject;
    const { realpath: _realpath, ...withoutPath } = validProject;
    expect(zAuthorizedProject.safeParse(withoutHash).success).toBe(false);
    expect(zAuthorizedProject.safeParse(withoutPath).success).toBe(false);
  });
});

describe("Zod schema: Agent, Workflow, Events, and Approval", () => {
  it("should validate AgentInfo, Workflow, ExecutionEvent, AuditEvent, and ApprovalRequest", () => {
    expect(
      zAgentInfo.safeParse({
        id: "agent_claude-code",
        slug: "claude-code",
        displayName: "Claude Code",
        binaryPath: "claude",
        status: "probed",
      }).success,
    ).toBe(true);

    expect(
      zWorkflow.safeParse({
        id: "workflow_1",
        projectId: "project_1",
        mode: TaskMode.TaskCompletion,
        name: "Bootstrap",
        status: "active",
        taskOrder: ["task_1"],
        currentIndex: 0,
        createdAt: "2026-12-31T00:00:00.000Z",
        updatedAt: "2026-12-31T00:00:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      zExecutionEvent.safeParse({
        id: "evt_1",
        taskId: "task_1",
        type: "task_status_changed",
        from: TaskStatus.Created,
        to: TaskStatus.Queued,
        timestamp: "2026-12-31T00:00:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      zAuditEvent.safeParse({
        id: "aud_1",
        actor: "mcp_client",
        action: "submit_task",
        target: "task_1",
        outcome: "success",
        timestamp: "2026-12-31T00:00:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      zApprovalRequest.safeParse({
        id: "appr_1",
        taskId: "task_1",
        riskLevel: TaskRiskLevel.Destructive,
        requestedBy: "mcp_client",
        requestedAt: "2026-12-31T00:00:00.000Z",
        expiresAt: "2026-12-31T01:00:00.000Z",
        approved: false,
      }).success,
    ).toBe(true);
  });
});

describe("MCP JSON Schema consistency", () => {
  const schemaByFile: Record<
    string,
    {
      $schema: string;
      title: string;
      type: string;
      required?: string[];
      properties: Record<string, unknown>;
      additionalProperties: boolean;
    }
  > = {
    "NewTaskSchema.json": newTaskSchema,
    "SubmitTaskSchema.json": submitTaskSchema,
    "GetTaskStatusSchema.json": getTaskStatusSchema,
    "GetReportSchema.json": getReportSchema,
    "GetDiffSchema.json": getDiffSchema,
    "GetTestResultsSchema.json": getTestResultsSchema,
    "RequestCorrectionSchema.json": requestCorrectionSchema,
    "GetTaskHistorySchema.json": getTaskHistorySchema,
    "ListAuthorizedProjectsSchema.json": listAuthorizedProjectsSchema,
    "ListAvailableAgentsSchema.json": listAvailableAgentsSchema,
  };
  const allSchemas = Object.values(schemaByFile);

  it("should contain 10 valid Draft-07 object schemas with additionalProperties disabled", () => {
    expect(allSchemas).toHaveLength(10);
    for (const schema of allSchemas) {
      expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
      expect(typeof schema.title).toBe("string");
      expect(schema.type).toBe("object");
      expect(schema.properties).toBeTypeOf("object");
      expect(schema.additionalProperties).toBe(false);
      if (schema.required !== undefined) {
        expect(Array.isArray(schema.required)).toBe(true);
      }
    }
  });

  it("should use valid draft-07 nullable types in SubmitTask and GetTaskHistory", () => {
    expect(submitTaskSchema.properties.agentId.type).toEqual(["string", "null"]);
    expect(getTaskHistorySchema.properties.cursor.type).toEqual(["string", "null"]);
  });

  it("should keep mode, riskLevel, and acceptance criterion kind enums in sync with Zod", () => {
    expect(newTaskSchema.properties.mode.enum).toEqual(zTaskMode.options);
    expect(submitTaskSchema.properties.mode.enum).toEqual(zTaskMode.options);
    expect(newTaskSchema.properties.riskLevel.enum).toEqual(zTaskRiskLevel.options);
    expect(submitTaskSchema.properties.riskLevel.enum).toEqual(zTaskRiskLevel.options);

    const expectedKinds = zAcceptanceCriterionKind.options;
    expect(newTaskSchema.properties.acceptanceCriteria.items.properties.kind.enum).toEqual(
      expectedKinds,
    );
    expect(submitTaskSchema.properties.acceptanceCriteria.items.properties.kind.enum).toEqual(
      expectedKinds,
    );
    expect(
      requestCorrectionSchema.properties.acceptanceCriteria.items.properties.kind.enum,
    ).toEqual(expectedKinds);
  });

  it("should enforce identifier patterns on task and project MCP lookup schemas", () => {
    expect(getTaskStatusSchema.properties.taskId.pattern).toBe("^task_[a-z0-9-]+$");
    expect(getReportSchema.properties.taskId.pattern).toBe("^task_[a-z0-9-]+$");
    expect(getDiffSchema.properties.taskId.pattern).toBe("^task_[a-z0-9-]+$");
    expect(getTestResultsSchema.properties.taskId.pattern).toBe("^task_[a-z0-9-]+$");
    expect(getTaskHistorySchema.properties.projectId.pattern).toBe("^project_[a-z0-9-]+$");
    expect(requestCorrectionSchema.properties.baseTaskId.pattern).toBe("^task_[a-z0-9-]+$");
  });

  it("should expose exactly 9 unique canonical MCP tools matching their JSON Schemas", () => {
    const expectedNames = [
      "submit_task",
      "get_task_status",
      "get_agent_report",
      "get_code_diff",
      "get_test_results",
      "request_correction",
      "get_task_history",
      "list_authorized_projects",
      "list_available_agents",
    ];
    expect([...MCP_TOOL_NAMES]).toEqual(expectedNames);
    expect(new Set(MCP_TOOL_NAMES).size).toBe(9);
    expect(Object.keys(MCP_TOOL_REGISTRY)).toEqual(expectedNames);

    const metadataList = getMcpToolMetadataList();
    expect(metadataList).toHaveLength(9);

    for (const name of MCP_TOOL_NAMES) {
      const contract = MCP_TOOL_REGISTRY[name];
      expect(contract.name).toBe(name);
      expect(contract.description.length).toBeGreaterThan(10);
      expect(contract.authorization.requiresAuthenticatedMcpClient).toBe(true);
      expect(contract.errorCodes.length).toBeGreaterThan(0);

      const jsonSchema = schemaByFile[contract.jsonSchemaFile];
      expect(jsonSchema, `Missing schema file ${contract.jsonSchemaFile}`).toBeDefined();
      expect([...(jsonSchema.required ?? [])]).toEqual([...contract.requiredFields]);
    }

    // Verify canonical names match input Zod validation strictly
    expect(
      MCP_TOOL_REGISTRY.get_task_status.inputSchema.safeParse({ taskId: "task_abc-1" }).success,
    ).toBe(true);
    expect(
      MCP_TOOL_REGISTRY.get_task_status.inputSchema.safeParse({ taskId: "bad-id" }).success,
    ).toBe(false);
    expect(
      MCP_TOOL_REGISTRY.get_task_status.inputSchema.safeParse({
        taskId: "task_abc-1",
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      MCP_TOOL_REGISTRY.list_authorized_projects.inputSchema.safeParse({ includeRevoked: true })
        .success,
    ).toBe(true);
    expect(
      MCP_TOOL_REGISTRY.list_available_agents.inputSchema.safeParse({ status: "probed" }).success,
    ).toBe(true);
    expect(
      MCP_TOOL_REGISTRY.list_available_agents.inputSchema.safeParse({ status: "unknown" }).success,
    ).toBe(false);
    expect(
      MCP_TOOL_REGISTRY.get_task_history.inputSchema.safeParse({ projectId: "project_demo-1" })
        .success,
    ).toBe(true);
    expect(MCP_TOOL_REGISTRY.get_task_history.inputSchema.safeParse({}).success).toBe(false);
  });
});

describe("TypeScript inference sanity", () => {
  it("zNewTask infer matches NewTask interface", () => {
    type Inferred = z.infer<typeof zNewTask>;
    const _check: Inferred = {
      projectId: "project_x",
      mode: "continuous_project",
      title: "",
      workingDir: "",
      dependsOn: [],
      acceptanceCriteria: [],
      riskLevel: "read",
      retryPolicy: { maxRetries: 0, backoffMs: 1, backoffFactor: 1 },
      descriptionSanitized: true,
      agentId: null,
      description: "",
    };
    void _check;
  });
});
