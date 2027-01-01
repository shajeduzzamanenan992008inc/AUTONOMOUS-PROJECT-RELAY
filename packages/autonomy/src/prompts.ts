import type { AcceptanceCriterion, TaskId } from "@relay/contracts";
import type { RelayDatabase, LocalRuntime } from "@relay/local-runtime";
import { sanitizeUntrustedOutput, sha256Hex } from "@relay/local-runtime";
import crypto from "node:crypto";

export interface PromptContext {
  projectName: string;
  taskTitle: string;
  taskObjective: string;
  scope: string;
  relevantFiles?: string[];
  constraints?: string[];
  securityRequirements?: string[];
  testingRequirements?: string[];
  acceptanceCriteria: AcceptanceCriterion[];
  reportingRequirements?: string[];
}

export interface StoredPromptVersion {
  id: string;
  taskId: TaskId;
  projectId: string;
  version: number;
  content: string;
  contentHash: string;
  generator: string;
  createdAt: string;
}

/**
 * Builds structured coding-agent prompts and stores an immutable version history per task.
 */
export function buildEngineeringPrompt(ctx: PromptContext): string {
  const sections: string[] = [
    `Project: ${ctx.projectName}`,
    `Task Objective: ${ctx.taskTitle}`,
    `Objective Detail:\n${ctx.taskObjective || "(none)"}`,
    `Exact Scope: ${ctx.scope}`,
  ];

  if (ctx.relevantFiles && ctx.relevantFiles.length > 0) {
    sections.push(
      `Relevant Files / Modules:\n${ctx.relevantFiles.map((f) => `- ${f}`).join("\n")}`,
    );
  }
  if (ctx.constraints && ctx.constraints.length > 0) {
    sections.push(`Constraints:\n${ctx.constraints.map((c) => `- ${c}`).join("\n")}`);
  }
  sections.push(
    `Security Requirements:\n${(
      ctx.securityRequirements ?? [
        "Do not access files outside the authorized project directory.",
        "Do not read, print, or commit secrets, tokens, or environment variables.",
        "Do not run destructive, commit, push, or remote operations without explicit approval.",
      ]
    )
      .map((c) => `- ${c}`)
      .join("\n")}`,
  );
  sections.push(
    `Testing Requirements:\n${(
      ctx.testingRequirements ?? [
        "Run applicable build, typecheck, and tests before reporting success.",
        "Report the real command output; never claim skipped tests passed.",
      ]
    )
      .map((c) => `- ${c}`)
      .join("\n")}`,
  );

  const criteria =
    ctx.acceptanceCriteria.length > 0
      ? ctx.acceptanceCriteria.map((c) => `- [${c.kind}] ${c.description}`).join("\n")
      : "- No explicit acceptance criteria declared";
  sections.push(`Acceptance Criteria:\n${criteria}`);

  sections.push(
    `Reporting Requirements:\n${(
      ctx.reportingRequirements ?? [
        "List changed files, commands run, test results, and any remaining issues.",
      ]
    )
      .map((c) => `- ${c}`)
      .join("\n")}`,
  );

  return sanitizeUntrustedOutput(sections.join("\n\n"), 65_536).text;
}

export class PromptRegistry {
  private readonly database: RelayDatabase;

  constructor(database: RelayDatabase) {
    this.database = database;
  }

  public recordPrompt(input: {
    taskId: TaskId;
    projectId: string;
    content: string;
    generator?: string;
  }): StoredPromptVersion {
    const latest = this.getLatestVersion(input.taskId);
    const version = latest + 1;
    const contentHash = sha256Hex(input.content);
    const id = `prompt_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();

    this.database.db
      .prepare(
        `INSERT INTO prompt_versions (id, task_id, project_id, version, content, content_hash, generator, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.taskId,
        input.projectId,
        version,
        input.content,
        contentHash,
        input.generator ?? "relay-prompt-generator",
        createdAt,
      );

    return {
      id,
      taskId: input.taskId,
      projectId: input.projectId,
      version,
      content: input.content,
      contentHash,
      generator: input.generator ?? "relay-prompt-generator",
      createdAt,
    };
  }

  public getLatestVersion(taskId: TaskId): number {
    const row = this.database.db
      .prepare("SELECT MAX(version) AS version FROM prompt_versions WHERE task_id = ?")
      .get(taskId) as { version: number | null } | undefined;
    return row?.version ? Number(row.version) : 0;
  }

  public listPromptVersions(taskId: TaskId): StoredPromptVersion[] {
    const rows = this.database.db
      .prepare("SELECT * FROM prompt_versions WHERE task_id = ? ORDER BY version ASC")
      .all(taskId) as unknown as Array<{
      id: string;
      task_id: TaskId;
      project_id: string;
      version: number;
      content: string;
      content_hash: string;
      generator: string;
      created_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      projectId: row.project_id,
      version: Number(row.version),
      content: row.content,
      contentHash: row.content_hash,
      generator: row.generator,
      createdAt: row.created_at,
    }));
  }

  public recordForTask(runtime: LocalRuntime, taskId: TaskId): StoredPromptVersion {
    const task = runtime.engine.getTaskOrThrow(taskId);
    const project = runtime.authorization.getProject(task.projectId);
    const content = buildEngineeringPrompt({
      projectName: project?.displayName ?? task.projectId,
      taskTitle: task.title,
      taskObjective: task.description,
      scope: `${task.mode} task in ${task.workingDir}`,
      acceptanceCriteria: task.acceptanceCriteria,
    });
    return this.recordPrompt({ taskId, projectId: task.projectId, content });
  }
}
