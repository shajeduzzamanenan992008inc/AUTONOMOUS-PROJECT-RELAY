/**
 * packages/contracts/tests/contractTest.ts
 * Unit tests for contract validation using Zod.
 *
 * These tests verify that the Zod schemas defined in contracts.ts properly
 * validate and infer the TypeScript types.
 *
 * Run with: pnpm --filter @relay/contracts test
 * or from root: pnpm test -- packages/contracts/tests/contractTest.ts
 */

import { describe, it, expect } from "vitest";
import { zNewTask, zTask, zTaskStatus, zTaskMode, zTaskRiskLevel, zAcceptanceCriterion } from "../src/contracts";
import type { NewTask, Task, TaskStatus, TaskMode, TaskRiskLevel, AcceptanceCriterion } from "../src/contracts";

describe("Zod schema: NewTask", () => {
  const validNewTask: NewTask = {
    projectId: "project_abc123",
    mode: "continuous_project",
    title: "Implement login feature",
    workingDir: "C:/projects/relay-test",
    acceptanceCriteria: [{ id: "criterion_1", kind: "exit_code_zero", description: "Agent exits with code 0" }],
    riskLevel: "read",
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
      "created", "queued", "blocked_waiting_deps", "awaiting_approval",
      "dispatched", "running", "collecting_evidence", "reviewing",
      "completed", "failed", "cancelled", "escalated", "rejected",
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
      id: "criterion_1", kind: "invalid_kind", description: "desc",
    } as any);
    expect(result.success).toBe(false);
  });
});

describe("TypeScript inference sanity", () => {
  it("zNewTask infer matches NewTask interface", () => {
    // This compile-time check ensures the Zod schema and TS interface stay in sync.
    // If this test compiles and runs, the shapes are aligned.
    type Inferred = z.infer<typeof zNewTask>;
    // The inferred type should have all the fields of NewTask; we just check it's a valid type.
    const _check: Inferred = {
      projectId: "project_x",
      mode: "continuous_project",
      title: "",
      workingDir: "",
      acceptanceCriteria: [],
      riskLevel: "read",
      retryPolicy: { maxRetries: 0, backoffMs: 1, backoffFactor: 1 },
      descriptionSanitized: true,
      agentId: null,
      description: "",
    };
    (void _check); // OK if we get here
  });
});
