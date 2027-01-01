import type { AcceptanceCriterion, ProjectId } from "@relay/contracts";
import type { RelayDatabase } from "@relay/local-runtime";
import crypto from "node:crypto";

export type RequirementStatus =
  | "NOT_STARTED"
  | "PLANNED"
  | "IN_PROGRESS"
  | "IMPLEMENTED"
  | "VERIFICATION_PENDING"
  | "VERIFIED"
  | "BLOCKED"
  | "FAILED"
  | "DEFERRED";

export interface Requirement {
  id: string;
  projectId: ProjectId;
  title: string;
  description: string;
  category: string;
  priority: number;
  scope: string;
  weight: number;
  dependencies: string[];
  acceptanceCriteria: AcceptanceCriterion[];
  implementationStatus: RequirementStatus;
  verificationStatus: RequirementStatus;
  evidenceRefs: string[];
  lastReview: { reviewer: string; outcome: string; at: string } | null;
  taskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateRequirementInput {
  projectId: ProjectId;
  title: string;
  description?: string;
  category?: string;
  priority?: number;
  scope?: string;
  weight?: number;
  dependencies?: string[];
  acceptanceCriteria?: AcceptanceCriterion[];
}

export interface RequirementProgress {
  projectId: ProjectId;
  totalRequirements: number;
  requiredWeight: number;
  verifiedWeight: number;
  implementedWeight: number;
  blockedWeight: number;
  remainingWeight: number;
  verifiedPercent: number;
  implementedPercent: number;
  explanation: string;
  counts: Record<RequirementStatus, number>;
  requirements: Requirement[];
}

const ALL_STATUSES: RequirementStatus[] = [
  "NOT_STARTED",
  "PLANNED",
  "IN_PROGRESS",
  "IMPLEMENTED",
  "VERIFICATION_PENDING",
  "VERIFIED",
  "BLOCKED",
  "FAILED",
  "DEFERRED",
];

function generateRequirementId(): string {
  return `requirement_${crypto.randomUUID().replace(/-/g, "")}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

interface RequirementRow {
  id: string;
  project_id: ProjectId;
  title: string;
  description: string;
  category: string;
  priority: number;
  scope: string;
  weight: number;
  dependencies_json: string;
  acceptance_criteria_json: string;
  implementation_status: RequirementStatus;
  verification_status: RequirementStatus;
  evidence_refs_json: string;
  last_review_json: string | null;
  task_ids_json: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: RequirementRow): Requirement {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: Number(row.priority),
    scope: row.scope,
    weight: Number(row.weight),
    dependencies: JSON.parse(row.dependencies_json) as string[],
    acceptanceCriteria: JSON.parse(row.acceptance_criteria_json) as AcceptanceCriterion[],
    implementationStatus: row.implementation_status,
    verificationStatus: row.verification_status,
    evidenceRefs: JSON.parse(row.evidence_refs_json) as string[],
    lastReview: row.last_review_json
      ? (JSON.parse(row.last_review_json) as Requirement["lastReview"])
      : null,
    taskIds: JSON.parse(row.task_ids_json) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Persistent Project Requirement Registry with a dependency-aware selection and
 * evidence-based, weighted progress calculation (Project Completion Intelligence Engine).
 */
export class RequirementRegistry {
  private readonly database: RelayDatabase;

  constructor(database: RelayDatabase) {
    this.database = database;
  }

  public createRequirement(input: CreateRequirementInput): Requirement {
    const id = generateRequirementId();
    const timestamp = nowIso();
    const dependencies = [...new Set(input.dependencies ?? [])];
    for (const dep of dependencies) {
      if (dep === id) {
        throw new Error("Requirement cannot depend on itself");
      }
      if (!this.getRequirement(dep)) {
        throw new Error(`Dependency requirement '${dep}' does not exist`);
      }
    }
    const weight = input.weight ?? 1;
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new Error("Requirement weight must be a positive number");
    }
    const priority = Math.trunc(input.priority ?? 3);
    if (priority < 1 || priority > 5) {
      throw new Error("Requirement priority must be between 1 and 5");
    }

    this.database.db
      .prepare(
        `INSERT INTO requirements (
          id, project_id, title, description, category, priority, scope, weight,
          dependencies_json, acceptance_criteria_json, implementation_status, verification_status,
          evidence_refs_json, task_ids_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NOT_STARTED', 'NOT_STARTED', '[]', '[]', ?, ?)`,
      )
      .run(
        id,
        input.projectId,
        input.title,
        input.description ?? "",
        input.category ?? "general",
        priority,
        input.scope ?? "project",
        weight,
        JSON.stringify(dependencies),
        JSON.stringify(input.acceptanceCriteria ?? []),
        timestamp,
        timestamp,
      );

    return this.getRequirementOrThrow(id);
  }

  public getRequirement(id: string): Requirement | null {
    const row = this.database.db.prepare("SELECT * FROM requirements WHERE id = ?").get(id) as
      RequirementRow | undefined;
    return row ? mapRow(row) : null;
  }

  public getRequirementOrThrow(id: string): Requirement {
    const req = this.getRequirement(id);
    if (!req) {
      throw new Error(`Requirement '${id}' not found`);
    }
    return req;
  }

  public listRequirements(projectId: ProjectId): Requirement[] {
    const rows = this.database.db
      .prepare(
        "SELECT * FROM requirements WHERE project_id = ? ORDER BY priority DESC, created_at ASC",
      )
      .all(projectId) as unknown as RequirementRow[];
    return rows.map(mapRow);
  }

  public updateRequirement(
    id: string,
    patch: {
      implementationStatus?: RequirementStatus;
      verificationStatus?: RequirementStatus;
      addEvidenceRef?: string;
      addTaskId?: string;
      lastReview?: Requirement["lastReview"];
      weight?: number;
      priority?: number;
    },
  ): Requirement {
    const existing = this.getRequirementOrThrow(id);
    const implementationStatus = patch.implementationStatus ?? existing.implementationStatus;
    const verificationStatus = patch.verificationStatus ?? existing.verificationStatus;
    const evidenceRefs = patch.addEvidenceRef
      ? [...new Set([...existing.evidenceRefs, patch.addEvidenceRef])]
      : existing.evidenceRefs;
    const taskIds = patch.addTaskId
      ? [...new Set([...existing.taskIds, patch.addTaskId])]
      : existing.taskIds;
    const lastReview = patch.lastReview ?? existing.lastReview;
    const weight = patch.weight ?? existing.weight;
    const priority = patch.priority ?? existing.priority;

    this.database.db
      .prepare(
        `UPDATE requirements
         SET implementation_status = ?, verification_status = ?, evidence_refs_json = ?,
             task_ids_json = ?, last_review_json = ?, weight = ?, priority = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        implementationStatus,
        verificationStatus,
        JSON.stringify(evidenceRefs),
        JSON.stringify(taskIds),
        lastReview ? JSON.stringify(lastReview) : null,
        weight,
        priority,
        nowIso(),
        id,
      );

    return this.getRequirementOrThrow(id);
  }

  /**
   * Selects the next dependency-ready requirement, highest priority first.
   * Unverified requirements are only selectable when all dependencies are VERIFIED.
   */
  public selectNextRequirement(projectId: ProjectId): Requirement | null {
    const requirements = this.listRequirements(projectId);
    const byId = new Map(requirements.map((req) => [req.id, req]));
    const done = new Set<RequirementStatus>(["VERIFIED", "DEFERRED"]);
    const blocked = new Set<RequirementStatus>(["BLOCKED"]);

    const candidates = requirements.filter((req) => {
      if (done.has(req.verificationStatus) || blocked.has(req.verificationStatus)) {
        return false;
      }
      return req.dependencies.every((depId) => {
        const dep = byId.get(depId);
        return dep ? dep.verificationStatus === "VERIFIED" : false;
      });
    });

    candidates.sort((a, b) => {
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      if (b.weight !== a.weight) {
        return b.weight - a.weight;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

    return candidates[0] ?? null;
  }

  /**
   * Deterministic weighted progress:
   * verifiedPercent = VERIFIED weight / required weight * 100.
   * DEFERRED requirements are excluded from required weight and shown separately.
   */
  public computeProgress(projectId: ProjectId): RequirementProgress {
    const requirements = this.listRequirements(projectId);
    const counts = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<
      RequirementStatus,
      number
    >;

    let requiredWeight = 0;
    let verifiedWeight = 0;
    let implementedWeight = 0;
    let blockedWeight = 0;
    let deferredWeight = 0;

    for (const req of requirements) {
      counts[req.verificationStatus] = (counts[req.verificationStatus] ?? 0) + 1;
      if (req.verificationStatus === "DEFERRED") {
        deferredWeight += req.weight;
        continue;
      }
      requiredWeight += req.weight;
      if (req.verificationStatus === "VERIFIED") {
        verifiedWeight += req.weight;
      } else if (req.verificationStatus === "BLOCKED") {
        blockedWeight += req.weight;
      }
      if (
        req.implementationStatus === "IMPLEMENTED" ||
        req.implementationStatus === "VERIFICATION_PENDING" ||
        req.implementationStatus === "VERIFIED"
      ) {
        implementedWeight += req.weight;
      }
    }

    const remainingWeight = Math.max(0, requiredWeight - verifiedWeight);
    const pct = (part: number, total: number) =>
      total > 0 ? Math.round((part / total) * 10000) / 100 : 0;

    const verifiedPercent = pct(verifiedWeight, requiredWeight);
    const implementedPercent = pct(implementedWeight, requiredWeight);

    const explanation =
      requiredWeight === 0
        ? "No required requirements registered; progress is 0%."
        : `Verified progress = ${verifiedWeight} verified weight / ${requiredWeight} required weight × 100 = ${verifiedPercent}%. ` +
          `Deferred weight (excluded): ${deferredWeight}. Blocked weight: ${blockedWeight}. ` +
          `Only VERIFIED requirements count as complete.`;

    return {
      projectId,
      totalRequirements: requirements.length,
      requiredWeight,
      verifiedWeight,
      implementedWeight,
      blockedWeight,
      remainingWeight,
      verifiedPercent,
      implementedPercent,
      explanation,
      counts,
      requirements,
    };
  }
}
