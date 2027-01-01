import crypto from "node:crypto";
import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TaskMode, TaskStatus, type ProjectId, type TaskId } from "@relay/contracts";
import type { AgentRegistry } from "@relay/agent-adapters";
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
}

export interface RelayApiServerHandle {
  server: http.Server;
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
  const { runtime, registry, orchestrator, requirements, reviews, prompts, notifications } =
    options;

  const server = http.createServer(async (req, res) => {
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
        });
        return;
      }

      if (method === "GET" && pathname === "/api/projects") {
        sendJson(res, 200, { projects: runtime.authorization.listProjects() });
        return;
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

      const taskActionMatch = /^\/api\/tasks\/(task_[A-Za-z0-9-]+)\/(approve|deny|review)$/.exec(
        pathname,
      );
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
          if (typeof body.telegramChatId === "string" || body.telegramChatId === null) {
            patch.telegramChatId = body.telegramChatId as string | null;
          }
          if (Array.isArray(body.enabledEvents)) {
            patch.enabledEvents = body.enabledEvents as NotificationSettings["enabledEvents"];
          }
          sendJson(res, 200, { settings: notifications.updateSettings(patch) });
          return;
        }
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
  });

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
    baseUrl: `http://${host}:${boundPort}`,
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
