import { zChatConnectionProfile, zProjectAgentBinding } from "@relay/contracts";
import { generateId, nowIso, sha256Hex } from "../database/ids.js";
import type { RelayDatabase } from "../database/database.js";
import type { ProjectAuthorizationService } from "../authorization/project-authorization.js";
import type { AuditLog } from "../events/audit-log.js";

export type RoutingDenyCode =
  | "BINDING_MISSING"
  | "BINDING_DISABLED"
  | "BINDING_PROJECT_MISMATCH"
  | "BINDING_CONNECTION_MISMATCH"
  | "BINDING_AGENT_MISMATCH"
  | "BINDING_AMBIGUOUS"
  | "CONNECTION_DISABLED"
  | "AGENT_UNAVAILABLE"
  | "AGENT_DISABLED"
  | "POLICY_MANUAL_CONFIRM_REQUIRED"
  | "FALLBACK_NOT_AUTHORIZED"
  | "WORKING_DIR_MISMATCH";

export interface RoutingDeny {
  allowed: false;
  code: RoutingDenyCode;
  reason: string;
  auditEventId: string;
}

export interface RoutingAllow {
  allowed: true;
  bindingId: string;
  executionId: string;
}

export type RoutingVerification = RoutingAllow | RoutingDeny;

export interface CreateConnectionInput {
  name: string;
  transport: "stdio" | "loopback_http" | "external_bridge";
  endpoint?: string;
  authMode: "none" | "bearer" | "mcp_profile";
  secretReference?: string;
  enabled?: boolean;
  createdBy?: string;
}

export interface CreateBindingInput {
  projectId: string;
  chatConnectionId: string;
  agentId: string;
  routingPolicy: "exclusive" | "manual_confirm";
  enabled?: boolean;
  createdBy?: string;
}

export interface AgentAvailabilityProvider {
  isAvailable(agentId: string): boolean;
  isEnabled(agentId: string): boolean;
}

export class RoutingService {
  constructor(
    private readonly database: RelayDatabase,
    private readonly authorization: ProjectAuthorizationService,
    private readonly auditLog: AuditLog,
  ) {}

  public createConnection(input: CreateConnectionInput): Record<string, unknown> {
    const now = nowIso();
    const connectionId = generateId("connection");
    const parsed = zChatConnectionProfile.safeParse({
      connectionId,
      name: input.name,
      transport: input.transport,
      ...(input.endpoint ? { endpoint: input.endpoint } : {}),
      authMode: input.authMode,
      enabled: input.enabled ?? true,
      ...(input.secretReference ? { secretReference: input.secretReference } : {}),
      createdAt: now,
      updatedAt: now,
      createdBy: input.createdBy ?? "dashboard",
    });
    if (!parsed.success) {
      throw new Error("Invalid connection profile");
    }
    this.database.db
      .prepare(
        `INSERT INTO chat_connection_profiles
         (connection_id,name,transport,endpoint,auth_mode,enabled,secret_reference,created_at,updated_at,created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        connectionId,
        parsed.data.name,
        parsed.data.transport,
        parsed.data.endpoint ?? null,
        parsed.data.authMode,
        parsed.data.enabled ? 1 : 0,
        parsed.data.secretReference ?? null,
        now,
        now,
        parsed.data.createdBy,
      );
    this.auditLog.record({
      actor: "user",
      action: "connection.create",
      target: connectionId,
      outcome: "success",
      detail: `Created ${parsed.data.transport} connection profile`,
    });
    return this.getConnection(connectionId)!;
  }

  public listConnections(): Record<string, unknown>[] {
    return this.database.db
      .prepare(
        `SELECT connection_id,name,transport,endpoint,auth_mode,enabled,secret_reference,
                last_test_at,last_test_status,last_test_detail,last_success_at,created_at,updated_at,created_by
         FROM chat_connection_profiles ORDER BY created_at ASC`,
      )
      .all() as Record<string, unknown>[];
  }

  public getConnection(connectionId: string): Record<string, unknown> | null {
    const row = this.database.db
      .prepare(
        `SELECT connection_id,name,transport,endpoint,auth_mode,enabled,secret_reference,
                last_test_at,last_test_status,last_test_detail,last_success_at,created_at,updated_at,created_by
         FROM chat_connection_profiles WHERE connection_id = ?`,
      )
      .get(connectionId) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  public createBinding(input: CreateBindingInput): Record<string, unknown> {
    const project = this.authorization.listProjects().find((p) => p.id === input.projectId);
    if (!project || project.status !== "active") {
      throw new Error("Project is missing or not active");
    }
    if (!this.getConnection(input.chatConnectionId)) {
      throw new Error("Connection profile not found");
    }
    const now = nowIso();
    const bindingId = generateId("binding");
    const parsed = zProjectAgentBinding.safeParse({
      bindingId,
      projectId: input.projectId,
      chatConnectionId: input.chatConnectionId,
      agentId: input.agentId,
      routingPolicy: input.routingPolicy,
      enabled: input.enabled ?? true,
      createdAt: now,
      updatedAt: now,
      createdBy: input.createdBy ?? "dashboard",
    });
    if (!parsed.success) {
      throw new Error("Invalid agent binding");
    }
    try {
      this.database.db
        .prepare(
          `INSERT INTO project_agent_bindings
           (binding_id,project_id,chat_connection_id,agent_id,routing_policy,enabled,created_at,updated_at,created_by)
           VALUES (?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          bindingId,
          parsed.data.projectId,
          parsed.data.chatConnectionId,
          parsed.data.agentId,
          parsed.data.routingPolicy,
          parsed.data.enabled ? 1 : 0,
          now,
          now,
          parsed.data.createdBy,
        );
    } catch {
      throw new Error("An active exclusive binding already exists for this project and connection");
    }
    this.auditLog.record({
      actor: "user",
      action: "binding.create",
      target: bindingId,
      outcome: "success",
      detail: `${parsed.data.projectId}:${parsed.data.chatConnectionId}:${parsed.data.agentId}`,
    });
    return this.getBinding(bindingId)!;
  }

  public listBindings(projectId?: string): Record<string, unknown>[] {
    const sql = projectId
      ? `SELECT * FROM project_agent_bindings WHERE project_id = ? ORDER BY created_at ASC`
      : `SELECT * FROM project_agent_bindings ORDER BY created_at ASC`;
    return (
      projectId ? this.database.db.prepare(sql).all(projectId) : this.database.db.prepare(sql).all()
    ) as Record<string, unknown>[];
  }

  public getBinding(bindingId: string): Record<string, unknown> | null {
    const row = this.database.db
      .prepare(`SELECT * FROM project_agent_bindings WHERE binding_id = ?`)
      .get(bindingId) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  public setBindingEnabled(bindingId: string, enabled: boolean): Record<string, unknown> {
    if (!this.getBinding(bindingId)) {
      throw new Error("Binding not found");
    }
    const now = nowIso();
    this.database.db
      .prepare(`UPDATE project_agent_bindings SET enabled = ?, updated_at = ? WHERE binding_id = ?`)
      .run(enabled ? 1 : 0, now, bindingId);
    this.auditLog.record({
      actor: "user",
      action: enabled ? "binding.enable" : "binding.disable",
      target: bindingId,
      outcome: "success",
    });
    return this.getBinding(bindingId)!;
  }

  public deleteBinding(bindingId: string): void {
    if (!this.getBinding(bindingId)) {
      throw new Error("Binding not found");
    }
    this.database.db
      .prepare(`DELETE FROM project_agent_bindings WHERE binding_id = ?`)
      .run(bindingId);
    this.auditLog.record({
      actor: "user",
      action: "binding.delete",
      target: bindingId,
      outcome: "success",
    });
  }

  public recordPromptEnvelope(input: {
    promptId: string;
    promptVersion: string;
    contentHash: string;
    projectId: string;
    chatConnectionId: string;
    agentId: string;
    bindingId: string;
    taskId: string;
    executionId: string;
    validationResult: "allowed" | "rejected";
    sanitizedReason?: string;
  }): void {
    const now = nowIso();
    this.database.transaction(() => {
      this.database.db
        .prepare(
          `INSERT OR REPLACE INTO prompt_envelopes
           (prompt_id,prompt_version,content_hash,project_id,chat_connection_id,agent_id,binding_id,task_id,execution_id,received_at,validation_result,sanitized_reason)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          input.promptId,
          input.promptVersion,
          input.contentHash,
          input.projectId,
          input.chatConnectionId,
          input.agentId,
          input.bindingId,
          input.taskId,
          input.executionId,
          now,
          input.validationResult,
          input.sanitizedReason ?? null,
        );
      this.database.db
        .prepare(
          `INSERT OR REPLACE INTO prompt_delivery_attempts
           (delivery_id,prompt_id,state,attempts,created_at,updated_at,sanitized_error)
           VALUES (?,?,?,?,?,?,?)`,
        )
        .run(
          generateId("delivery"),
          input.promptId,
          input.validationResult === "allowed" ? "delivered" : "rejected",
          1,
          now,
          now,
          input.sanitizedReason ?? null,
        );
    });
  }

  public listPromptEnvelopes(projectId?: string): Record<string, unknown>[] {
    const sql = projectId
      ? `SELECT e.*, d.delivery_id,d.state,d.attempts,d.updated_at AS delivery_updated_at,d.sanitized_error
         FROM prompt_envelopes e LEFT JOIN prompt_delivery_attempts d ON d.prompt_id=e.prompt_id
         WHERE e.project_id=? ORDER BY e.received_at DESC`
      : `SELECT e.*, d.delivery_id,d.state,d.attempts,d.updated_at AS delivery_updated_at,d.sanitized_error
         FROM prompt_envelopes e LEFT JOIN prompt_delivery_attempts d ON d.prompt_id=e.prompt_id
         ORDER BY e.received_at DESC`;
    return (
      projectId ? this.database.db.prepare(sql).all(projectId) : this.database.db.prepare(sql).all()
    ) as Record<string, unknown>[];
  }

  public retryPromptDelivery(promptId: string): Record<string, unknown> {
    const envelope = this.database.db
      .prepare(`SELECT * FROM prompt_envelopes WHERE prompt_id=?`)
      .get(promptId) as Record<string, unknown> | undefined;
    if (!envelope) {
      throw new Error("Prompt envelope not found");
    }
    const attempt = this.database.db
      .prepare(
        `SELECT * FROM prompt_delivery_attempts WHERE prompt_id=? ORDER BY updated_at DESC LIMIT 1`,
      )
      .get(promptId) as Record<string, unknown> | undefined;
    if (!attempt) {
      throw new Error("Prompt delivery attempt not found");
    }
    if (String(attempt.state) === "delivered") {
      return this.database.db
        .prepare(`SELECT * FROM prompt_delivery_attempts WHERE prompt_id=?`)
        .get(promptId) as Record<string, unknown>;
    }
    if (String(attempt.state) === "rejected") {
      throw new Error("Rejected prompt deliveries require a corrected envelope and binding");
    }
    if (String(attempt.state) !== "failed" && String(attempt.state) !== "pending") {
      throw new Error("Prompt delivery state is not retryable");
    }
    const now = nowIso();
    const attempts = Number(attempt.attempts) + 1;
    if (attempts > 5) {
      throw new Error("Prompt delivery retry limit reached");
    }
    this.database.db
      .prepare(
        `UPDATE prompt_delivery_attempts
         SET state='delivered', attempts=?, updated_at=?, sanitized_error=NULL
         WHERE prompt_id=?`,
      )
      .run(attempts, now, promptId);
    return this.database.db
      .prepare(`SELECT * FROM prompt_delivery_attempts WHERE prompt_id=?`)
      .get(promptId) as Record<string, unknown>;
  }

  public verifyDispatch(
    input: {
      projectId: string;
      chatConnectionId: string;
      agentId: string;
      taskId: string;
      executionId?: string;
      promptId?: string;
      promptVersion?: string;
      workingDir: string;
      manualConfirmed?: boolean;
    },
    agents?: AgentAvailabilityProvider,
  ): RoutingVerification {
    const executionId = input.executionId ?? generateId("execution");
    const project = this.authorization.listProjects().find((p) => p.id === input.projectId);
    if (!project || project.status !== "active") {
      return this.deny(executionId, "BINDING_MISSING", "Project is missing or not active");
    }
    const connection = this.getConnection(input.chatConnectionId) as { enabled: number } | null;
    if (!connection) {
      return this.deny(
        executionId,
        "BINDING_CONNECTION_MISMATCH",
        "Connection profile is not configured",
      );
    }
    if (Number(connection.enabled) !== 1) {
      return this.deny(executionId, "CONNECTION_DISABLED", "Connection profile is disabled");
    }
    const bindings = this.listBindings(input.projectId).filter(
      (b) => b.chat_connection_id === input.chatConnectionId,
    );
    if (bindings.length === 0) {
      return this.deny(
        executionId,
        "BINDING_MISSING",
        "No active binding exists for this project and connection",
      );
    }
    if (bindings.length > 1) {
      return this.deny(executionId, "BINDING_AMBIGUOUS", "Multiple bindings match this route");
    }
    const binding = bindings[0] as Record<string, unknown>;
    if (Number(binding.enabled) !== 1) {
      return this.deny(executionId, "BINDING_DISABLED", "The binding is disabled");
    }
    if (binding.project_id !== input.projectId) {
      return this.deny(
        executionId,
        "BINDING_PROJECT_MISMATCH",
        "Project does not match the binding",
      );
    }
    if (binding.chat_connection_id !== input.chatConnectionId) {
      return this.deny(
        executionId,
        "BINDING_CONNECTION_MISMATCH",
        "Connection does not match the binding",
      );
    }
    if (binding.agent_id !== input.agentId) {
      return this.deny(executionId, "BINDING_AGENT_MISMATCH", "Agent does not match the binding");
    }
    if (agents && !agents.isEnabled(input.agentId)) {
      return this.deny(executionId, "AGENT_DISABLED", "The assigned agent is disabled");
    }
    if (agents && !agents.isAvailable(input.agentId)) {
      return this.deny(executionId, "AGENT_UNAVAILABLE", "The assigned agent is unavailable");
    }
    if (binding.routing_policy === "manual_confirm" && !input.manualConfirmed) {
      return this.deny(
        executionId,
        "POLICY_MANUAL_CONFIRM_REQUIRED",
        "Manual confirmation is required",
      );
    }
    const auth = this.authorization.verifyAccess(
      input.projectId as Parameters<ProjectAuthorizationService["verifyAccess"]>[0],
      input.workingDir,
      "exec",
    );
    if (!auth.authorized || !auth.resolvedRealpath) {
      return this.deny(
        executionId,
        "WORKING_DIR_MISMATCH",
        "Working directory is not authorized for the project",
      );
    }

    const now = nowIso();
    const promptId = input.promptId ?? generateId("prompt");
    const promptVersion = input.promptVersion ?? sha256Hex(promptId).slice(0, 16);
    this.database.transaction(() => {
      const taskExists = this.database.db
        .prepare(`SELECT id FROM tasks WHERE id = ?`)
        .get(input.taskId);
      if (taskExists) {
        this.database.db
          .prepare(
            `INSERT OR REPLACE INTO execution_routing_context
             (execution_id,task_id,project_id,chat_connection_id,binding_id,agent_id,routing_policy,prompt_id,prompt_version,working_dir,created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(
            executionId,
            input.taskId,
            input.projectId,
            input.chatConnectionId,
            String(binding.binding_id),
            String(input.agentId),
            String(binding.routing_policy),
            promptId,
            promptVersion,
            String(auth.resolvedRealpath),
            now,
          );
      }
      this.auditLog.record({
        actor: "runtime",
        action: "routing.dispatch_allow",
        target: input.taskId,
        outcome: "success",
        detail: `${input.projectId}:${input.chatConnectionId}:${input.agentId}`,
      });
    });
    return { allowed: true, bindingId: String(binding.binding_id), executionId };
  }

  private deny(executionId: string, code: RoutingDenyCode, reason: string): RoutingDeny {
    const audit = this.auditLog.record({
      actor: "runtime",
      action: "routing.dispatch_deny",
      target: executionId,
      outcome: "denied",
      detail: `${code}: ${reason}`,
    });
    return { allowed: false, code, reason, auditEventId: audit.id };
  }
}
