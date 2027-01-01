import { TaskStatus, type ProjectId, type TaskId } from "@relay/contracts";
import {
  evaluateAcceptanceCriteria,
  sanitizeUntrustedOutput,
  type AcceptanceEvaluationItem,
  type LocalRuntime,
} from "@relay/local-runtime";
import crypto from "node:crypto";
import type { RequirementRegistry } from "./requirements.js";

export type ReviewOutcome = "PASS" | "FAIL" | "PARTIALLY_PASS" | "BLOCKED" | "NEEDS_APPROVAL";
export type Reviewer = "local_evidence" | "mcp_client" | "user";

export interface ReviewDecision {
  id: string;
  taskId: TaskId;
  projectId: ProjectId;
  requirementId: string | null;
  reviewer: Reviewer;
  outcome: ReviewOutcome;
  rationale: string;
  evidenceHash: string | null;
  criteria: AcceptanceEvaluationItem[];
  createdAt: string;
}

export interface PendingExternalReview {
  taskId: TaskId;
  projectId: ProjectId;
  title: string;
  status: TaskStatus;
  evidenceHash: string | null;
  filesChanged: string[];
  hasDiff: boolean;
  hasTestResults: boolean;
  localReviewOutcome: ReviewOutcome | null;
}

export class ReviewError extends Error {
  public readonly code: "not_found" | "validation_error" | "evidence_required" | "blocked";

  constructor(code: ReviewError["code"], message: string) {
    super(message);
    this.name = "ReviewError";
    this.code = code;
  }
}

interface ReviewRow {
  id: string;
  task_id: TaskId;
  project_id: ProjectId;
  requirement_id: string | null;
  reviewer: Reviewer;
  outcome: ReviewOutcome;
  rationale: string;
  evidence_hash: string | null;
  criteria_json: string;
  created_at: string;
}

function mapReviewRow(row: ReviewRow): ReviewDecision {
  return {
    id: row.id,
    taskId: row.task_id,
    projectId: row.project_id,
    requirementId: row.requirement_id,
    reviewer: row.reviewer,
    outcome: row.outcome,
    rationale: row.rationale,
    evidenceHash: row.evidence_hash,
    criteria: JSON.parse(row.criteria_json) as AcceptanceEvaluationItem[],
    createdAt: row.created_at,
  };
}

/**
 * Independent review layer.
 * - `reviewWithLocalEvidence()` derives a decision strictly from stored, hash-verified evidence.
 * - `submitExternalReview()` accepts a review submitted by an active MCP client (ChatGPT) or user.
 *   A task is never labelled as ChatGPT-reviewed unless an external decision was actually submitted.
 */
export class ReviewEngine {
  private readonly runtime: LocalRuntime;
  private readonly requirements?: RequirementRegistry;

  constructor(runtime: LocalRuntime, requirements?: RequirementRegistry) {
    this.runtime = runtime;
    this.requirements = requirements;
  }

  public reviewWithLocalEvidence(taskId: TaskId, requirementId?: string): ReviewDecision {
    const task = this.runtime.engine.getTask(taskId);
    if (!task) {
      throw new ReviewError("not_found", `Task '${taskId}' not found`);
    }

    if (task.status === TaskStatus.AwaitingApproval) {
      return this.persistDecision({
        taskId,
        projectId: task.projectId,
        requirementId,
        reviewer: "local_evidence",
        outcome: "NEEDS_APPROVAL",
        rationale: "Task is awaiting explicit user approval before execution",
        evidenceHash: null,
        criteria: [],
      });
    }

    const evidence = this.runtime.engine.getLatestEvidence(taskId);
    if (!evidence || evidence.taskId !== taskId || evidence.projectId !== task.projectId) {
      const outcome: ReviewOutcome = task.status === TaskStatus.Completed ? "BLOCKED" : "FAIL";
      const decision = this.persistDecision({
        taskId,
        projectId: task.projectId,
        requirementId,
        reviewer: "local_evidence",
        outcome,
        rationale: evidence
          ? "Evidence ownership check failed; review blocked"
          : "No execution evidence recorded; completion cannot be verified",
        evidenceHash: evidence?.contentHash ?? null,
        criteria: [],
      });
      this.syncRequirement(task.projectId, requirementId, decision, evidence?.id);
      return decision;
    }

    const exitCode = task.result?.exitCode ?? 0;
    const evaluation = evaluateAcceptanceCriteria(task.acceptanceCriteria, {
      exitCode,
      evidence: evidence.evidence,
      sanitizedLog: `${evidence.stdoutSanitized}\n${evidence.stderrSanitized}`,
      workingDirRealpath: task.workingDir,
    });

    const satisfied = evaluation.items.filter((i) => i.satisfied).length;
    const total = evaluation.items.length;

    let outcome: ReviewOutcome;
    if (task.status !== TaskStatus.Completed) {
      outcome = "FAIL";
    } else if (total === 0) {
      outcome = "PASS";
    } else if (satisfied === total) {
      outcome = "PASS";
    } else if (satisfied > 0) {
      outcome = "PARTIALLY_PASS";
    } else {
      outcome = "FAIL";
    }

    const failed = evaluation.items.filter((i) => !i.satisfied);
    const rationale =
      outcome === "PASS"
        ? total === 0
          ? "Task completed with hash-verified evidence; no explicit acceptance criteria declared"
          : `All ${total} acceptance criteria satisfied by hash-verified evidence`
        : `Task status '${task.status}'; ${failed.length}/${total} acceptance criteria failed: ${failed
            .map((i) => `${i.criterionId} (${i.detail})`)
            .join("; ")}`;

    const decision = this.persistDecision({
      taskId,
      projectId: task.projectId,
      requirementId,
      reviewer: "local_evidence",
      outcome,
      rationale,
      evidenceHash: evidence.contentHash,
      criteria: evaluation.items,
    });
    this.syncRequirement(task.projectId, requirementId, decision, evidence.id);
    return decision;
  }

  public submitExternalReview(input: {
    taskId: TaskId;
    requirementId?: string;
    outcome: ReviewOutcome;
    rationale: string;
    reviewer: "mcp_client" | "user";
  }): ReviewDecision {
    const allowed: ReviewOutcome[] = [
      "PASS",
      "FAIL",
      "PARTIALLY_PASS",
      "BLOCKED",
      "NEEDS_APPROVAL",
    ];
    if (!allowed.includes(input.outcome)) {
      throw new ReviewError(
        "validation_error",
        `Invalid review outcome '${String(input.outcome)}'`,
      );
    }
    const task = this.runtime.engine.getTask(input.taskId);
    if (!task) {
      throw new ReviewError("not_found", `Task '${input.taskId}' not found`);
    }
    const rationale = sanitizeUntrustedOutput(input.rationale.trim(), 2_000).text;
    if (rationale.length === 0) {
      throw new ReviewError("validation_error", "Review rationale is required");
    }

    const evidence = this.runtime.engine.getLatestEvidence(input.taskId);
    if (input.outcome === "PASS") {
      if (task.status !== TaskStatus.Completed) {
        throw new ReviewError(
          "evidence_required",
          `Cannot submit PASS for task '${input.taskId}' in status '${task.status}'; task is not completed`,
        );
      }
      if (!evidence || evidence.taskId !== task.id || evidence.projectId !== task.projectId) {
        throw new ReviewError(
          "evidence_required",
          `Cannot submit PASS without verified evidence for task '${input.taskId}'`,
        );
      }
    }

    const decision = this.persistDecision({
      taskId: task.id,
      projectId: task.projectId,
      requirementId: input.requirementId,
      reviewer: input.reviewer,
      outcome: input.outcome,
      rationale,
      evidenceHash: evidence?.contentHash ?? null,
      criteria: [],
    });
    this.syncRequirement(task.projectId, input.requirementId, decision, evidence?.id);
    return decision;
  }

  public listDecisions(taskId: TaskId): ReviewDecision[] {
    const rows = this.runtime.database.db
      .prepare("SELECT * FROM review_decisions WHERE task_id = ? ORDER BY created_at ASC")
      .all(taskId) as unknown as ReviewRow[];
    return rows.map(mapReviewRow);
  }

  public getLatestExternalDecision(taskId: TaskId): ReviewDecision | null {
    const row = this.runtime.database.db
      .prepare(
        `SELECT * FROM review_decisions
         WHERE task_id = ? AND reviewer IN ('mcp_client', 'user')
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(taskId) as ReviewRow | undefined;
    return row ? mapReviewRow(row) : null;
  }

  /** Completed tasks that have no external (ChatGPT/MCP or user) review yet. */
  public listPendingExternalReviews(projectId?: ProjectId): PendingExternalReview[] {
    const tasks = this.runtime.engine.listTasks({
      ...(projectId ? { projectId } : {}),
      status: TaskStatus.Completed,
      limit: 500,
    });

    const pending: PendingExternalReview[] = [];
    for (const task of tasks) {
      if (this.getLatestExternalDecision(task.id)) {
        continue;
      }
      const evidence = this.runtime.engine.getLatestEvidence(task.id);
      const local = this.listDecisions(task.id)
        .filter((d) => d.reviewer === "local_evidence")
        .at(-1);
      pending.push({
        taskId: task.id,
        projectId: task.projectId,
        title: task.title,
        status: task.status,
        evidenceHash: evidence?.contentHash ?? null,
        filesChanged: evidence?.evidence.filesChanged ?? [],
        hasDiff: Boolean(evidence?.evidence.diff),
        hasTestResults: Boolean(evidence?.evidence.testResults),
        localReviewOutcome: local?.outcome ?? null,
      });
    }
    return pending;
  }

  private persistDecision(input: {
    taskId: TaskId;
    projectId: ProjectId;
    requirementId?: string;
    reviewer: Reviewer;
    outcome: ReviewOutcome;
    rationale: string;
    evidenceHash: string | null;
    criteria: AcceptanceEvaluationItem[];
  }): ReviewDecision {
    const id = `review_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();
    const safeRationale = sanitizeUntrustedOutput(input.rationale, 4_000).text;

    this.runtime.database.db
      .prepare(
        `INSERT INTO review_decisions
          (id, task_id, project_id, requirement_id, reviewer, outcome, rationale, evidence_hash, criteria_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.taskId,
        input.projectId,
        input.requirementId ?? null,
        input.reviewer,
        input.outcome,
        safeRationale,
        input.evidenceHash,
        JSON.stringify(input.criteria),
        createdAt,
      );

    this.runtime.auditLog.record({
      actor:
        input.reviewer === "user"
          ? "user"
          : input.reviewer === "mcp_client"
            ? "mcp_client"
            : "runtime",
      action: "review.submit",
      target: input.taskId,
      outcome: input.outcome === "PASS" ? "success" : "failure",
      detail: `reviewer=${input.reviewer} outcome=${input.outcome}`,
      ...(input.evidenceHash ? { contentHash: input.evidenceHash } : {}),
    });

    return {
      id,
      taskId: input.taskId,
      projectId: input.projectId,
      requirementId: input.requirementId ?? null,
      reviewer: input.reviewer,
      outcome: input.outcome,
      rationale: safeRationale,
      evidenceHash: input.evidenceHash,
      criteria: input.criteria,
      createdAt,
    };
  }

  private syncRequirement(
    projectId: ProjectId,
    requirementId: string | undefined,
    decision: ReviewDecision,
    evidenceId: string | undefined,
  ): void {
    if (!this.requirements || !requirementId) {
      return;
    }
    const req = this.requirements.getRequirement(requirementId);
    if (!req || req.projectId !== projectId) {
      return;
    }

    const addEvidenceRef = evidenceId ? `evidence:${evidenceId}` : undefined;
    const lastReview = {
      reviewer: decision.reviewer,
      outcome: decision.outcome,
      at: decision.createdAt,
    };

    if (decision.outcome === "PASS") {
      this.requirements.updateRequirement(requirementId, {
        implementationStatus: "VERIFIED",
        verificationStatus: "VERIFIED",
        ...(addEvidenceRef ? { addEvidenceRef } : {}),
        lastReview,
      });
      return;
    }

    if (decision.outcome === "FAIL" || decision.outcome === "PARTIALLY_PASS") {
      this.requirements.updateRequirement(requirementId, {
        implementationStatus: "IN_PROGRESS",
        verificationStatus: "FAILED",
        ...(addEvidenceRef ? { addEvidenceRef } : {}),
        lastReview,
      });
      return;
    }

    if (decision.outcome === "BLOCKED") {
      this.requirements.updateRequirement(requirementId, {
        implementationStatus: "IN_PROGRESS",
        verificationStatus: "BLOCKED",
        lastReview,
      });
      return;
    }

    this.requirements.updateRequirement(requirementId, {
      verificationStatus: "VERIFICATION_PENDING",
      ...(req.implementationStatus === "NOT_STARTED"
        ? { implementationStatus: "PLANNED" as const }
        : {}),
      lastReview,
    });
  }
}
