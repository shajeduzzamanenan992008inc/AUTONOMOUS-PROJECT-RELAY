import crypto from "node:crypto";
import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TaskMode, TaskStatus, type AgentId, type ProjectId, type TaskId } from "@relay/contracts";
import type { AgentRegistry, TaskExecutionPipeline } from "@relay/agent-adapters";
import {
  OrchestrationError,
  sanitizeUntrustedOutput,
  type LocalRuntime,
} from "@relay/local-runtime";
import type { AutonomousOrchestrator, OrchestratorError } from "./orchestrator.js";
import type { NotificationService, NotificationSettings } from "./notifications.js";
import type { PromptRegistry } from "./prompts.js";
import type { RequirementRegistry, RequirementStatus } from "./requirements.js";
import type { ReviewEngine, ReviewOutcome } from "./review.js";

export interface RelayApiServerOptions {
  runtime: LocalRuntime;
  registry?: AgentRegistry;
  pipeline?: TaskExecutionPipeline;
  orchestrator?: AutonomousOrchestrator;
  requirements?: RequirementRegistry;
  reviews?: ReviewEngine;
  prompts?: PromptRegistry;
  notifications?: NotificationService;
  /** Loopback bind address (default 127.0.0.1). Non-loopback is refused. */
  host?: string;
  /** TCP port (default 3200, 0 = random free port). */
  port?: number;
  /** Bearer token; when omitted a random token is generated and returned in the handle. */
  authToken?: string;
  maxBodyBytes?: number;
  dashboardHtmlPath?: string;
  /** Optional PEM certificate and private key for loopback HTTPS transport. */
  httpsCertPath?: string;
  httpsKeyPath?: string;
}

export interface RelayApiServerHandle {
  server: http.Server | https.Server;
  host: string;
  port: number;
  token: string;
  baseUrl: string;
  close(): Promise<void>;
}

const DEFAULT_DASHBOARD_PATH = fileURLToPath(new URL("../public/index.html", import.meta.url));

function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === "127.0.0.1" || normalized === "localhost" || normalized === "::1";
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload, "utf8"),
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(payload);
}

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function verifyToken(req: IncomingMessage, expected: string): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return false;
  }
  const provided = header.slice("Bearer ".length);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("payload_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("invalid_json"));
      }
    });
    req.on("error", reject);
  });
}

function asObject(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function parseRequirementStatusList(): RequirementStatus[] {
  return [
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
}

/**
 * Local loopback-only authenticated HTTP API + Web Dashboard server (Phase 9).
 * Binds to 127.0.0.1 by default, refuses non-loopback hosts, enforces Bearer auth
 * on all /api/* routes, rejects cross-origin browser requests, and never exposes secrets.
 */
export async function startRelayApiServer(
  options: RelayApiServerOptions,
): Promise<RelayApiServerHandle> {
  const host = options.host ?? "127.0.0.1";
  if (!isLoopbackHost(host)) {
    throw new Error(
      `Refusing to bind Relay API server to non-loopback host '${host}'. Only 127.0.0.1, localhost, or ::1 are allowed.`,
    );
  }
  const token = options.authToken ?? crypto.randomBytes(24).toString("hex");
  const maxBodyBytes = options.maxBodyBytes ?? 1_048_576;
  const dashboardPath = options.dashboardHtmlPath ?? DEFAULT_DASHBOARD_PATH;
  if (Boolean(options.httpsCertPath) !== Boolean(options.httpsKeyPath)) {
    throw new Error("Both httpsCertPath and httpsKeyPath are required for HTTPS");
  }
  const {
    runtime,
    registry,
    pipeline,
    orchestrator,
    requirements,
    reviews,
    prompts,
    notifications,
  } = options;

  const requestHandler = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (!isOriginAllowed(req.headers.origin)) {
        sendJson(res, 403, { error: "Cross-origin requests are forbidden" });
        return;
      }

      const url = new URL(req.url ?? "/", `http://${host}`);
      const pathname = url.pathname;
      const method = req.method ?? "GET";

      if (pathname === "/health" && method === "GET") {
        sendJson(res, 200, {
          status: "ok",
          schemaVersion: runtime.database.getSchemaVersion(),
          runtimeState: runtime.getLifecycleState(),
        });

        return;
      }

      if ((pathname === "/" || pathname === "/dashboard") && method === "GET") {
        if (!fs.existsSync(dashboardPath)) {
          sendJson(res, 404, { error: "Dashboard assets are not available" });
          return;
        }
        const html = fs.readFileSync(dashboardPath, "utf8");
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-length": Buffer.byteLength(html, "utf8"),
          "x-content-type-options": "nosniff",
          "content-security-policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
          "cache-control": "no-store",
        });
        res.end(html);
        return;
      }

      if (!pathname.startsWith("/api/")) {
        sendJson(res, 404, { error: "Not found" });
        return;
      }

      if (!verifyToken(req, token)) {
        sendJson(res, 401, { error: "Unauthorized: provide a valid Bearer token" });
        return;
      }

      let body: Record<string, unknown> = {};
      if (method === "POST" || method === "PUT") {
        try {
          body = asObject(await readJsonBody(req, maxBodyBytes));
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (msg === "payload_too_large") {
            sendJson(res, 413, { error: "Payload too large" });
          } else {
            sendJson(res, 400, { error: "Invalid JSON body" });
          }
          return;
        }
      }

      // ---- Routes ----
      if (method === "GET" && pathname === "/api/overview") {
        const projects = runtime.authorization.listProjects();
        const progress = requirements
          ? projects.map((p) => requirements.computeProgress(p.id))
          : [];
        const taskCounts = runtime.database.db
          .prepare(`SELECT status, COUNT(*) AS count FROM tasks GROUP BY status`)
          .all() as Array<{ status: string; count: number }>;
        const counts = Object.fromEntries(taskCounts.map((row) => [row.status, Number(row.count)]));
        sendJson(res, 200, {
          runtimeState: runtime.getLifecycleState(),
          schemaVersion: runtime.database.getSchemaVersion(),
          projects,
          orchestrators: orchestrator?.listStates() ?? [],
          progress,
          agents: registry?.listAsAgentInfo() ?? [],
          notificationSettings: notifications?.getSettings() ?? null,
          pendingReviewCount: reviews?.listPendingExternalReviews().length ?? 0,
          recoveryReport: runtime.getLastRecoveryReport(),
          executionCounts: {
            active: (counts.running ?? 0) + (counts.dispatched ?? 0),
            queued: counts.queued ?? 0,
            completed: counts.completed ?? 0,
            failed: counts.failed ?? 0,
            blocked: (counts.blocked_waiting_deps ?? 0) + (counts.awaiting_approval ?? 0),
          },
        });
        return;
      }

      if (method === "GET" && pathname === "/api/projects") {
        sendJson(res, 200, { projects: runtime.authorization.listProjects() });
        return;
      }

      const projectActionMatch =
        /^\/api\/projects\/(project_[A-Za-z0-9-]+)(?:\/(test|enable|suspend))?$/.exec(pathname);
      if (projectActionMatch) {
        const projectId = projectActionMatch[1] as ProjectId;
        const action = projectActionMatch[2];
        if (method === "GET" || (method === "POST" && action === "test")) {
          const project = runtime.authorization.getProject(projectId);
          if (!project) {
            sendJson(res, 404, { error: "Project not found" });
            return;
          }
          const check = runtime.authorization.verifyAccess(projectId, project.realpath, "read");
          sendJson(res, check.authorized ? 200 : 409, {
            project,
            test: {
              authorized: check.authorized,
              realpath: check.resolvedRealpath ?? null,
              reason: check.reason ?? null,
            },
          });
          return;
        }
        if (method === "POST" && action === "enable") {
          try {
            const project = runtime.authorization.activateProject(projectId, "dashboard");
            sendJson(res, 200, { project });
          } catch (err) {
            sendJson(res, 404, { error: err instanceof Error ? err.message : "Project not found" });
          }
          return;
        }
        if (method === "POST" && action === "suspend") {
          try {
            const project = runtime.authorization.suspendProject(projectId, "dashboard");
            sendJson(res, 200, { project });
          } catch (err) {
            sendJson(res, 404, { error: err instanceof Error ? err.message : "Project not found" });
          }
          return;
        }
        if (method === "DELETE") {
          try {
            const project = runtime.authorization.revokeProject(projectId, "dashboard");
            sendJson(res, 200, { project, removedFromRegistration: true });
          } catch (err) {
            sendJson(res, 404, { error: err instanceof Error ? err.message : "Project not found" });
          }
          return;
        }
      }

      if (method === "POST" && pathname === "/api/projects/authorize") {
        const targetPath = asString(body.path);
        const consentConfirmed = body.consentConfirmed === true;
        if (!targetPath) {
          sendJson(res, 400, { error: "Project path is required" });
          return;
        }
        const allowedOpsInput = Array.isArray(body.allowedOps) ? body.allowedOps : ["read"];
        const allowedOps = allowedOpsInput.filter(
          (op): op is "read" | "write" | "exec" => op === "read" || op === "write" || op === "exec",
        );
        const project = runtime.authorization.registerProject({
          path: targetPath,
          ...(asString(body.displayName) ? { displayName: asString(body.displayName) } : {}),
          allowedOps: allowedOps.length > 0 ? allowedOps : ["read"],
          consentConfirmed,
          grantedBy: "dashboard",
        });
        sendJson(res, 201, { project });
        return;
      }

      if (method === "GET" && pathname === "/api/tasks") {
        const projectId = url.searchParams.get("projectId") ?? undefined;
        const tasks = runtime.engine.listTasks({
          ...(projectId ? { projectId: projectId as ProjectId } : {}),
          limit: 500,
        });
        sendJson(res, 200, {
          tasks: tasks.map((t) => ({
            id: t.id,
            projectId: t.projectId,
            title: t.title,
            status: t.status,
            mode: t.mode,
            riskLevel: t.riskLevel,
            attemptCount: t.attemptCount,
            agentId: t.agentId,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          })),
        });
        return;
      }

      const taskDetailMatch = /^\/api\/tasks\/(task_[A-Za-z0-9-]+)$/.exec(pathname);
      if (method === "GET" && taskDetailMatch) {
        const taskId = taskDetailMatch[1] as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          sendJson(res, 404, { error: "Task not found" });
          return;
        }
        const evidence = runtime.engine.getLatestEvidence(taskId);
        sendJson(res, 200, {
          task,
          evidence: evidence
            ? {
                id: evidence.id,
                logId: evidence.evidence.logId,
                contentHash: evidence.contentHash,
                filesChanged: evidence.evidence.filesChanged,
                diff: evidence.evidence.diff ?? null,
                testResults: evidence.evidence.testResults ?? null,
                stdoutSanitized: sanitizeUntrustedOutput(evidence.stdoutSanitized, 65_536).text,
                stderrSanitized: sanitizeUntrustedOutput(evidence.stderrSanitized, 32_768).text,
                createdAt: evidence.createdAt,
              }
            : null,
          prompts: prompts?.listPromptVersions(taskId) ?? [],
          reviews: reviews?.listDecisions(taskId) ?? [],
          events: runtime.events.list({ taskId, limit: 200 }),
        });
        return;
      }

      const taskActionMatch =
        /^\/api\/tasks\/(task_[A-Za-z0-9-]+)\/(approve|deny|review|stop)$/.exec(pathname);
      if (method === "POST" && taskActionMatch) {
        const taskId = taskActionMatch[1] as TaskId;
        const action = taskActionMatch[2];
        if (action === "approve") {
          const updated = runtime.engine.approveTask(
            taskId,
            asString(body.approvedBy) ?? "dashboard-user",
          );
          sendJson(res, 200, { task: { id: updated.id, status: updated.status } });
          return;
        }
        if (action === "deny") {
          const updated = runtime.engine.denyApproval(
            taskId,
            asString(body.deniedBy) ?? "dashboard-user",
            asString(body.reason),
          );
          sendJson(res, 200, { task: { id: updated.id, status: updated.status } });
          return;
        }
        if (action === "stop") {
          const terminated = await runtime.supervisor.terminateTask(taskId);
          const cancelled = runtime.engine.cancelTask(taskId, "Stopped by dashboard user");
          runtime.auditLog.record({
            actor: "user",
            action: "execution.stop",
            target: taskId,
            outcome: terminated ? "success" : "failure",
            detail: "Selected execution stopped by authorized dashboard action",
          });
          sendJson(res, 200, { task: { id: cancelled.id, status: cancelled.status }, terminated });
          return;
        }
        if (!reviews) {
          sendJson(res, 503, { error: "Review engine is not configured" });
          return;
        }
        const outcome = asString(body.outcome) as ReviewOutcome | undefined;
        if (!outcome) {
          sendJson(res, 400, { error: "Review outcome is required" });
          return;
        }
        const reviewer = body.reviewer === "user" ? "user" : "mcp_client";
        const decision = reviews.submitExternalReview({
          taskId,
          ...(asString(body.requirementId) ? { requirementId: asString(body.requirementId) } : {}),
          outcome,
          rationale: asString(body.rationale) ?? "",
          reviewer,
        });
        sendJson(res, 200, { review: decision });
        return;
      }

      if (method === "GET" && pathname === "/api/agents") {
        sendJson(res, 200, { agents: registry?.listAsAgentInfo() ?? [] });
        return;
      }

      const agentActionMatch =
        /^\/api\/agents\/(agent_[A-Za-z0-9-]+)\/(enable|disable|probe)$/.exec(pathname);
      if (agentActionMatch && registry) {
        const agentId = agentActionMatch[1] as AgentId;
        const action = agentActionMatch[2];
        if (method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }
        if (action === "enable" || action === "disable") {
          registry.setEnabled(agentId, action === "enable");
          runtime.database.db
            .prepare(
              `INSERT INTO agent_configs(agent_id,enabled,executable_path,permitted_capabilities_json,config_json,updated_at,updated_by)
               VALUES (?,?,?,?,?,?,?)
               ON CONFLICT(agent_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
            )
            .run(
              agentId,
              action === "enable" ? 1 : 0,
              null,
              "[]",
              "{}",
              new Date().toISOString(),
              "dashboard",
            );
          runtime.auditLog.record({
            actor: "user",
            action: `agent.${action}`,
            target: agentId,
            outcome: "success",
          });
          sendJson(res, 200, { agentId, enabled: action === "enable" });
          return;
        }
        const adapter = registry.get(agentId);
        if (!adapter) {
          sendJson(res, 404, { error: "Agent not found" });
          return;
        }
        const probe = await adapter.probe();
        sendJson(res, 200, { probe });
        return;
      }

      if (pathname === "/api/connections") {
        if (method === "GET") {
          sendJson(res, 200, { connections: runtime.routing.listConnections() });
          return;
        }
        if (method === "POST") {
          const name = asString(body.name);
          const transport = asString(body.transport);
          const authMode = asString(body.authMode);
          if (!name || !transport || !authMode) {
            sendJson(res, 400, { error: "name, transport, and authMode are required" });
            return;
          }
          if (!["stdio", "loopback_http", "external_bridge"].includes(transport)) {
            sendJson(res, 400, { error: "Invalid connection transport" });
            return;
          }
          if (!["none", "bearer", "mcp_profile"].includes(authMode)) {
            sendJson(res, 400, { error: "Invalid authentication mode" });
            return;
          }
          const connection = runtime.routing.createConnection({
            name,
            transport: transport as "stdio" | "loopback_http" | "external_bridge",
            authMode: authMode as "none" | "bearer" | "mcp_profile",
            ...(asString(body.endpoint) ? { endpoint: asString(body.endpoint) } : {}),
            ...(asString(body.secretReference)
              ? { secretReference: asString(body.secretReference) }
              : {}),
            enabled: body.enabled !== false,
            createdBy: "dashboard",
          });
          sendJson(res, 201, { connection });
          return;
        }
      }

      const connectionMatch =
        /^\/api\/connections\/(connection_[A-Za-z0-9-]+)(?:\/(test|reconnect))?$/.exec(pathname);
      if (connectionMatch) {
        const connectionId = connectionMatch[1];
        const action = connectionMatch[2];
        if (method === "GET" && !action) {
          const connection = runtime.routing.getConnection(connectionId);
          if (!connection) {
            sendJson(res, 404, { error: "Connection not found" });
            return;
          }
          sendJson(res, 200, { connection });
          return;
        }
        if (method === "POST" && (action === "test" || action === "reconnect")) {
          const connection = runtime.routing.getConnection(connectionId);
          if (!connection) {
            sendJson(res, 404, { error: "Connection not found" });
            return;
          }
          const transport = String(connection.transport);
          const result =
            transport === "stdio"
              ? {
                  status: "configured",
                  detail: "Local stdio profile configured; external session unverified",
                }
              : transport === "loopback_http"
                ? {
                    status: "configured",
                    detail:
                      "Loopback HTTP endpoint; HTTP reachability must be verified by the active MCP process",
                  }
                : {
                    status: "unverified",
                    detail:
                      "External bridge connectivity cannot be verified in a loopback-only host",
                  };
          runtime.database.db
            .prepare(
              `UPDATE chat_connection_profiles
               SET last_test_at=?, last_test_status=?, last_test_detail=?,
                   last_success_at=CASE WHEN ?='configured' THEN ? ELSE last_success_at END
               WHERE connection_id=?`,
            )
            .run(
              new Date().toISOString(),
              result.status,
              result.detail,
              result.status,
              result.status === "configured" ? new Date().toISOString() : null,
              connectionId,
            );
          sendJson(res, 200, { connectionId, result });
          return;
        }
      }

      if (pathname === "/api/bindings") {
        if (method === "GET") {
          const projectId = url.searchParams.get("projectId") ?? undefined;
          sendJson(res, 200, { bindings: runtime.routing.listBindings(projectId) });
          return;
        }
        if (method === "POST") {
          const projectId = asString(body.projectId);
          const chatConnectionId = asString(body.chatConnectionId);
          const agentId = asString(body.agentId);
          const routingPolicy = asString(body.routingPolicy);
          if (!projectId || !chatConnectionId || !agentId || !routingPolicy) {
            sendJson(res, 400, {
              error: "projectId, chatConnectionId, agentId, and routingPolicy are required",
            });
            return;
          }
          if (!["exclusive", "manual_confirm"].includes(routingPolicy)) {
            sendJson(res, 400, { error: "Invalid routing policy" });
            return;
          }
          try {
            const binding = runtime.routing.createBinding({
              projectId,
              chatConnectionId,
              agentId,
              routingPolicy: routingPolicy as "exclusive" | "manual_confirm",
              enabled: body.enabled !== false,
              createdBy: "dashboard",
            });
            sendJson(res, 201, { binding });
          } catch (err) {
            sendJson(res, 409, { error: err instanceof Error ? err.message : "Binding conflict" });
          }
          return;
        }
      }

      const bindingMatch = /^\/api\/bindings\/(binding_[A-Za-z0-9-]+)(?:\/(enable|disable))?$/.exec(
        pathname,
      );
      if (bindingMatch) {
        const bindingId = bindingMatch[1];
        const action = bindingMatch[2];
        if (method === "GET" && !action) {
          const binding = runtime.routing.getBinding(bindingId);
          if (!binding) {
            sendJson(res, 404, { error: "Binding not found" });
            return;
          }
          sendJson(res, 200, { binding });
          return;
        }
        if (method === "POST" && (action === "enable" || action === "disable")) {
          try {
            const binding = runtime.routing.setBindingEnabled(bindingId, action === "enable");
            sendJson(res, 200, { binding });
          } catch (err) {
            sendJson(res, 404, { error: err instanceof Error ? err.message : "Binding not found" });
          }
          return;
        }
        if (method === "DELETE") {
          try {
            runtime.routing.deleteBinding(bindingId);
            sendJson(res, 200, { deleted: true });
          } catch (err) {
            sendJson(res, 404, { error: err instanceof Error ? err.message : "Binding not found" });
          }
          return;
        }
      }

      if (method === "POST" && pathname === "/api/bindings/effective-route") {
        const result = runtime.routing.verifyDispatch({
          projectId: asString(body.projectId) ?? "",
          chatConnectionId: asString(body.chatConnectionId) ?? "",
          agentId: asString(body.agentId) ?? "",
          taskId: asString(body.taskId) ?? "task_preview",
          workingDir: asString(body.workingDir) ?? "",
          manualConfirmed: body.manualConfirmed === true,
        });
        sendJson(res, result.allowed ? 200 : 409, { route: result });
        return;
      }

      if (method === "GET" && pathname === "/api/executions") {
        const projectId = url.searchParams.get("projectId");
        const sessions = projectId
          ? runtime.database.db
              .prepare(
                `SELECT * FROM agent_execution_sessions WHERE project_id=? ORDER BY started_at DESC LIMIT 500`,
              )
              .all(projectId)
          : runtime.database.db
              .prepare(`SELECT * FROM agent_execution_sessions ORDER BY started_at DESC LIMIT 500`)
              .all();
        sendJson(res, 200, {
          executions: sessions,
          routingContexts: runtime.database.db
            .prepare(`SELECT * FROM execution_routing_context ORDER BY created_at DESC LIMIT 500`)
            .all(),
        });
        return;
      }

      if (method === "GET" && pathname === "/api/prompts") {
        const projectId = url.searchParams.get("projectId") ?? undefined;
        sendJson(res, 200, { deliveries: runtime.routing.listPromptEnvelopes(projectId) });
        return;
      }

      const promptRetryMatch = /^\/api\/prompts\/(prompt_[A-Za-z0-9-]+)\/retry$/.exec(pathname);
      if (method === "POST" && promptRetryMatch) {
        try {
          const attempt = await runtime.routing.retryPromptDelivery(
            promptRetryMatch[1],
            async (envelope) => {
              if (!pipeline) {
                return {
                  dispatched: false,
                  acknowledged: false,
                  sanitizedError: "No authorized transport dispatcher",
                };
              }
              const taskId = String(envelope.task_id);
              const result = await pipeline.executeTask(taskId as TaskId, { actor: "mcp_client" });
              if (!result.dispatched) {
                return {
                  dispatched: false,
                  acknowledged: false,
                  sanitizedError: result.requiresApproval
                    ? "Task requires explicit approval"
                    : "Task could not be dispatched",
                };
              }
              const report = result.report;
              const acknowledged = report?.status === "completed";
              const acknowledgmentId = report?.sessionId ?? String(envelope.execution_id);
              const acknowledgmentPayload = JSON.stringify({
                taskId,
                executionId: String(envelope.execution_id),
                status: report?.status ?? null,
                exitCode: report?.exitCode ?? null,
                signal: report?.signal ?? null,
              });
              return {
                dispatched: true,
                acknowledged,
                acknowledgmentId,
                acknowledgmentHash: `sha256:${crypto
                  .createHash("sha256")
                  .update(acknowledgmentPayload)
                  .digest("hex")}`,
                sanitizedError: acknowledged
                  ? undefined
                  : sanitizeUntrustedOutput(
                      report?.errorMessage ?? report?.summary ?? "Agent dispatch failed",
                      512,
                    ).text,
              };
            },
          );
          sendJson(res, 200, { attempt });
        } catch (err) {
          sendJson(res, 409, { error: err instanceof Error ? err.message : "Retry rejected" });
        }
        return;
      }

      if (method === "GET" && pathname === "/api/reports") {
        const projectId = url.searchParams.get("projectId");
        const tasks = runtime.engine.listTasks({
          ...(projectId ? { projectId: projectId as ProjectId } : {}),
          limit: 500,
        });
        const reports = tasks
          .map((task) => {
            const evidence = runtime.engine.getLatestEvidence(task.id);
            return {
              taskId: task.id,
              projectId: task.projectId,
              title: task.title,
              status: task.status,
              agentId: task.agentId,
              evidenceHash: evidence?.contentHash ?? null,
              reportAvailable: evidence !== null,
            };
          })
          .filter((report) => report.reportAvailable);
        sendJson(res, 200, { reports });
        return;
      }

      const reportMatch = /^\/api\/reports\/(task_[A-Za-z0-9-]+)$/.exec(pathname);
      if (method === "GET" && reportMatch) {
        const taskId = reportMatch[1] as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          sendJson(res, 404, { error: "Report not found" });
          return;
        }
        const evidence = runtime.engine.getLatestEvidence(taskId);
        sendJson(res, 200, {
          report: {
            projectId: task.projectId,
            taskId: task.id,
            title: task.title,
            status: task.status,
            agentId: task.agentId,
            evidence: evidence,
            reviews: reviews?.listDecisions(taskId) ?? [],
            routingContext: runtime.database.db
              .prepare(
                `SELECT * FROM execution_routing_context WHERE task_id=? ORDER BY created_at DESC`,
              )
              .all(taskId),
            returnToChatGptStatus: evidence ? "pending_external_review" : "not_available",
          },
        });
        return;
      }

      if (method === "GET" && pathname === "/api/events") {
        const projectId = url.searchParams.get("projectId");
        sendJson(res, 200, {
          events: projectId
            ? runtime.database.db
                .prepare(
                  `SELECT execution_events.* FROM execution_events
                   JOIN tasks ON tasks.id=execution_events.task_id
                   WHERE tasks.project_id=? ORDER BY execution_events.timestamp DESC LIMIT 300`,
                )
                .all(projectId)
            : runtime.events.list({ limit: 300 }),
          audit: runtime.auditLog.list({ limit: 300 }),
        });
        return;
      }

      if (method === "GET" && pathname === "/api/settings") {
        const rows = runtime.database.db
          .prepare(
            `SELECT setting_key,value_json,updated_at,updated_by FROM app_settings ORDER BY setting_key ASC`,
          )
          .all() as Array<{
          setting_key: string;
          value_json: string;
          updated_at: string;
          updated_by: string;
        }>;
        sendJson(res, 200, {
          settings: Object.fromEntries(
            rows.map((row) => [
              row.setting_key,
              {
                value: JSON.parse(row.value_json),
                updatedAt: row.updated_at,
                updatedBy: row.updated_by,
              },
            ]),
          ),
        });
        return;
      }

      if (method === "GET" && pathname === "/api/system/diagnostics") {
        sendJson(res, 200, {
          diagnostics: {
            runtimeState: runtime.getLifecycleState(),
            schemaVersion: runtime.database.getSchemaVersion(),
            databasePath:
              runtime.database.path === ":memory:"
                ? ":memory:"
                : path.basename(runtime.database.path),
            platform: process.platform,
            nodeVersion: process.version,
            pid: process.pid,
            recoveryReport: runtime.getLastRecoveryReport(),
          },
        });
        return;
      }

      if (method === "POST" && pathname === "/api/system/backup") {
        if (runtime.database.path === ":memory:") {
          sendJson(res, 409, { error: "In-memory databases cannot be backed up to disk" });
          return;
        }
        const backupRoot = path.resolve(process.cwd(), ".relay", "backups");
        fs.mkdirSync(backupRoot, { recursive: true });
        runtime.database.db.exec("PRAGMA wal_checkpoint(FULL);");
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const backupName = `relay-${timestamp}.db`;
        const backupPath = path.resolve(backupRoot, backupName);
        if (!backupPath.startsWith(`${backupRoot}${path.sep}`)) {
          sendJson(res, 400, { error: "Invalid backup path" });
          return;
        }
        fs.copyFileSync(runtime.database.path, backupPath);
        fs.chmodSync(backupPath, 0o600);
        runtime.auditLog.record({
          actor: "user",
          action: "system.backup",
          target: "database",
          outcome: "success",
          detail: "SQLite database backup created",
        });
        sendJson(res, 201, {
          backup: {
            fileName: backupName,
            bytes: fs.statSync(backupPath).size,
          },
        });
        return;
      }

      if (method === "PUT" && pathname === "/api/settings") {
        const allowed = new Set(["timeoutMs", "retryLimit", "retentionDays", "telemetryEnabled"]);
        const updates = Object.entries(body).filter(([key]) => allowed.has(key));
        runtime.database.transaction(() => {
          for (const [key, value] of updates) {
            runtime.database.db
              .prepare(
                `INSERT INTO app_settings(setting_key,value_json,updated_at,updated_by)
                 VALUES (?,?,?,?)
                 ON CONFLICT(setting_key) DO UPDATE SET value_json=excluded.value_json,
                 updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
              )
              .run(key, JSON.stringify(value), new Date().toISOString(), "dashboard");
          }
        });
        runtime.auditLog.record({
          actor: "user",
          action: "settings.update",
          target: "app_settings",
          outcome: "success",
          detail: `Updated ${updates.length} setting(s)`,
        });
        sendJson(res, 200, { updated: updates.map(([key]) => key) });
        return;
      }

      if (method === "GET" && pathname === "/api/requirements") {
        const projectId = url.searchParams.get("projectId");
        if (!requirements || !projectId) {
          sendJson(res, 400, { error: "projectId query parameter is required" });
          return;
        }
        sendJson(res, 200, {
          progress: requirements.computeProgress(projectId as ProjectId),
          allowedStatuses: parseRequirementStatusList(),
        });
        return;
      }

      if (method === "POST" && pathname === "/api/requirements") {
        if (!requirements) {
          sendJson(res, 503, { error: "Requirement registry is not configured" });
          return;
        }
        const projectId = asString(body.projectId);
        const title = asString(body.title);
        if (!projectId || !title) {
          sendJson(res, 400, { error: "projectId and title are required" });
          return;
        }
        const requirement = requirements.createRequirement({
          projectId: projectId as ProjectId,
          title,
          ...(asString(body.description) ? { description: asString(body.description) } : {}),
          ...(typeof body.priority === "number" ? { priority: body.priority } : {}),
          ...(typeof body.weight === "number" ? { weight: body.weight } : {}),
          ...(Array.isArray(body.dependencies)
            ? { dependencies: body.dependencies.filter((d): d is string => typeof d === "string") }
            : {}),
        });
        sendJson(res, 201, { requirement });
        return;
      }

      if (method === "GET" && pathname === "/api/reviews/pending") {
        const projectId = url.searchParams.get("projectId");
        sendJson(res, 200, {
          pending:
            reviews?.listPendingExternalReviews(
              (projectId ?? undefined) as ProjectId | undefined,
            ) ?? [],
        });
        return;
      }

      if (method === "POST" && pathname === "/api/orchestrator/start") {
        if (!orchestrator) {
          sendJson(res, 503, { error: "Orchestrator is not configured" });
          return;
        }
        const projectId = asString(body.projectId);
        const instruction = asString(body.instruction);
        const workingDir = asString(body.workingDir);
        if (!projectId || !instruction || !workingDir) {
          sendJson(res, 400, { error: "projectId, instruction, and workingDir are required" });
          return;
        }
        const modeInput = asString(body.mode);
        const mode =
          modeInput === "continuous_project"
            ? TaskMode.ContinuousProject
            : modeInput === "task_completion"
              ? TaskMode.TaskCompletion
              : undefined;
        const state = orchestrator.startProject({
          projectId: projectId as ProjectId,
          instruction,
          workingDir,
          ...(mode ? { mode } : {}),
          ...(typeof body.maxIterations === "number" ? { maxIterations: body.maxIterations } : {}),
          ...(Array.isArray(body.requirements) ? { requirements: body.requirements as never } : {}),
        });
        if (state.status === "running") {
          void orchestrator.run(state.projectId).catch(() => undefined);
        }
        sendJson(res, 200, { state });
        return;
      }

      const orchestratorMatch =
        /^\/api\/orchestrator\/(project_[A-Za-z0-9-]+)(?:\/(pause|resume|cancel|run))?$/.exec(
          pathname,
        );
      if (orchestratorMatch) {
        if (!orchestrator) {
          sendJson(res, 503, { error: "Orchestrator is not configured" });
          return;
        }
        const projectId = orchestratorMatch[1] as ProjectId;
        const action = orchestratorMatch[2];
        if (method === "GET" && !action) {
          const state = orchestrator.getState(projectId);
          if (!state) {
            sendJson(res, 404, { error: "No orchestrator state for project" });
            return;
          }
          sendJson(res, 200, { state });
          return;
        }
        if (method === "POST" && action === "pause") {
          sendJson(res, 200, { state: orchestrator.pause(projectId) });
          return;
        }
        if (method === "POST" && action === "resume") {
          const resumed = orchestrator.resume(projectId);
          void orchestrator.run(projectId).catch(() => undefined);
          sendJson(res, 200, { state: resumed });
          return;
        }
        if (method === "POST" && action === "cancel") {
          sendJson(res, 200, { state: orchestrator.cancel(projectId) });
          return;
        }
        if (method === "POST" && action === "run") {
          const state = await orchestrator.run(projectId, 25);
          sendJson(res, 200, { state });
          return;
        }
      }

      if (notifications && pathname === "/api/notifications/settings") {
        if (method === "GET") {
          sendJson(res, 200, { settings: notifications.getSettings() });
          return;
        }
        if (method === "PUT") {
          const patch: Partial<NotificationSettings> = {};
          if (typeof body.desktopEnabled === "boolean") patch.desktopEnabled = body.desktopEnabled;
          if (typeof body.soundEnabled === "boolean") patch.soundEnabled = body.soundEnabled;
          if (typeof body.soundVolume === "number") patch.soundVolume = body.soundVolume;
          if (typeof body.telegramEnabled === "boolean")
            patch.telegramEnabled = body.telegramEnabled;
          if (Array.isArray(body.enabledEvents)) {
            patch.enabledEvents = body.enabledEvents as NotificationSettings["enabledEvents"];
          }
          sendJson(res, 200, { settings: notifications.updateSettings(patch) });
          return;
        }
      }

      if (notifications && method === "GET" && pathname === "/api/notifications/telegram/status") {
        sendJson(res, 200, { telegram: await notifications.getTelegramStatus() });
        return;
      }

      if (
        notifications &&
        method === "POST" &&
        pathname === "/api/notifications/telegram/connect"
      ) {
        const botToken = asString(body.botToken);
        const chatId = asString(body.chatId);
        if (!botToken || !chatId) {
          sendJson(res, 400, { error: "botToken and chatId are required" });
          return;
        }
        try {
          const status = await notifications.connectTelegram(botToken, chatId);
          sendJson(res, 200, { telegram: status });
        } catch (err) {
          sendJson(res, 409, {
            error: err instanceof Error ? err.message : "Telegram credential storage failed",
          });
        }
        return;
      }

      if (notifications && method === "POST" && pathname === "/api/notifications/telegram/test") {
        const status = await notifications.getTelegramStatus();
        if (!status.configured) {
          sendJson(res, 409, { error: "Telegram is not configured" });
          return;
        }
        const deliveries = await notifications.sendTestNotification();
        sendJson(res, 200, { deliveries });
        return;
      }

      if (
        notifications &&
        method === "POST" &&
        pathname === "/api/notifications/telegram/disconnect"
      ) {
        await notifications.disconnectTelegram();
        sendJson(res, 200, {
          telegram: await notifications.getTelegramStatus(),
          disconnected: true,
        });
        return;
      }

      if (notifications && method === "POST" && pathname === "/api/notifications/test") {
        const deliveries = await notifications.sendTestNotification();
        sendJson(res, 200, { deliveries });
        return;
      }

      if (notifications && method === "POST" && pathname === "/api/notifications/retry") {
        const retried = await notifications.retryFailedDeliveries();
        sendJson(res, 200, { retried });
        return;
      }

      if (notifications && method === "GET" && pathname === "/api/notifications/deliveries") {
        sendJson(res, 200, { deliveries: notifications.listDeliveries(100) });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const safe = sanitizeUntrustedOutput(message, 400).text;
      const codeName = err instanceof Error ? err.name : "Error";
      let status = 500;
      if (codeName === "OrchestrationError" && err instanceof OrchestrationError) {
        status =
          err.code === "not_found"
            ? 404
            : err.code === "authorization_denied"
              ? 403
              : err.code === "runtime_not_ready"
                ? 503
                : 400;
      } else if (codeName === "AuthorizationError" || codeName === "ReviewError") {
        status = 400;
      } else if (codeName === "OrchestratorError") {
        const code = (err as OrchestratorError).code;
        status =
          code === "not_found"
            ? 404
            : code === "authorization_denied"
              ? 403
              : code === "approval_required"
                ? 409
                : 400;
      } else if (codeName === "TaskStatus" || message.includes("UNIQUE")) {
        status = 409;
      }
      sendJson(res, status, { error: safe, code: codeName });
    }
  };

  let server: http.Server | https.Server;
  if (options.httpsCertPath && options.httpsKeyPath) {
    let cert: Buffer;
    let key: Buffer;
    try {
      cert = fs.readFileSync(options.httpsCertPath);
      key = fs.readFileSync(options.httpsKeyPath);
    } catch (err) {
      throw new Error(
        `Unable to read the Relay HTTPS certificate or key: ${err instanceof Error ? err.message : "unknown error"}`,
        { cause: err },
      );
    }
    server = https.createServer({ cert, key, minVersion: "TLSv1.2" }, requestHandler);
  } else {
    server = http.createServer(requestHandler);
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 3200, host, () => resolve());
  });

  const address = server.address();
  const boundPort = typeof address === "object" && address ? address.port : (options.port ?? 3200);

  return {
    server,
    host,
    port: boundPort,
    token,
    baseUrl: `${options.httpsCertPath && options.httpsKeyPath ? "https" : "http"}://${host}:${boundPort}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

/** Helper for status filtering in clients. */
export function isTaskTerminal(status: TaskStatus): boolean {
  return (
    status === TaskStatus.Completed ||
    status === TaskStatus.Failed ||
    status === TaskStatus.Cancelled ||
    status === TaskStatus.Escalated ||
    status === TaskStatus.Rejected
  );
}

/** Normalizes a filesystem path for dashboard display (no secrets, no traversal). */
export function safeDisplayPath(input: string): string {
  return path.normalize(input).slice(0, 512);
}
