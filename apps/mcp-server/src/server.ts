import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import crypto from "node:crypto";
import {
  CONTRACTS_VERSION,
  MCP_TOOL_REGISTRY,
  TaskMode,
  TaskRiskLevel,
  TaskStatus,
  zGetAgentReportInput,
  zGetAgentReportOutput,
  zGetCodeDiffInput,
  zGetCodeDiffOutput,
  zGetTaskHistoryInput,
  zGetTaskHistoryOutput,
  zGetTaskStatusInput,
  zGetTaskStatusOutput,
  zGetTestResultsInput,
  zGetTestResultsOutput,
  zListAuthorizedProjectsInput,
  zListAuthorizedProjectsOutput,
  zListAvailableAgentsInput,
  zListAvailableAgentsOutput,
  zRequestCorrectionInput,
  zRequestCorrectionOutput,
  zSubmitTaskInput,
  zSubmitTaskOutput,
  type AgentId,
  type McpToolErrorCode,
  type ProjectId,
  type TaskId,
} from "@relay/contracts";
import type { AgentRegistry, TaskExecutionPipeline } from "@relay/agent-adapters";
import {
  OrchestrationError,
  sanitizeUntrustedOutput,
  type LocalRuntime,
} from "@relay/local-runtime";

export interface RelayMcpServerDependencies {
  runtime: LocalRuntime;
  registry: AgentRegistry;
  pipeline: TaskExecutionPipeline;
  maxOutputBytes?: number;
  autoExecuteSubmittedTasks?: boolean;
  /** Optional override for background task execution error callback. */
  onBackgroundError?: (taskId: TaskId, error: unknown) => void;
}

function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function errorResult(code: McpToolErrorCode, rawMessage: string) {
  const safeMessage = sanitizeUntrustedOutput(rawMessage, 1_024).text;
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: { code, message: safeMessage } }),
      },
    ],
  };
}

function mapEnumRisk(risk: "read" | "write" | "destructive" | "push"): TaskRiskLevel {
  switch (risk) {
    case "read":
      return TaskRiskLevel.Read;
    case "write":
      return TaskRiskLevel.Write;
    case "destructive":
      return TaskRiskLevel.Destructive;
    case "push":
      return TaskRiskLevel.Push;
  }
}

function mapEnumMode(mode: "continuous_project" | "task_completion"): TaskMode {
  return mode === "continuous_project" ? TaskMode.ContinuousProject : TaskMode.TaskCompletion;
}

function assertAuthorizedActiveProject(
  runtime: LocalRuntime,
  projectId: ProjectId,
): { authorized: true } | { authorized: false; reason: string } {
  const project = runtime.authorization.getProject(projectId);
  if (!project) {
    return { authorized: false, reason: `Project '${projectId}' is not authorized` };
  }
  if (project.status !== "active") {
    return {
      authorized: false,
      reason: `Project '${projectId}' is not active (status='${project.status}')`,
    };
  }
  const activeAuth = runtime.authorization.getActiveAuthorization(projectId);
  if (!activeAuth) {
    return {
      authorized: false,
      reason: `Project '${projectId}' has no active authorization record`,
    };
  }
  return { authorized: true };
}

function recordMcpAudit(
  runtime: LocalRuntime,
  action: string,
  target: string,
  outcome: "success" | "failure" | "denied",
  detail: string,
): void {
  try {
    runtime.auditLog.record({
      actor: "mcp_client",
      action: `mcp.${action}`,
      target: sanitizeUntrustedOutput(target, 256).text,
      outcome,
      detail: sanitizeUntrustedOutput(detail, 512).text,
    });
  } catch {
    // Audit write failure must not expose stack traces to MCP client.
  }
}

function handleCaughtError(runtime: LocalRuntime, toolName: string, target: string, err: unknown) {
  if (err instanceof OrchestrationError) {
    const code: McpToolErrorCode =
      err.code === "not_found"
        ? "not_found"
        : err.code === "authorization_denied"
          ? "unauthorized_project"
          : err.code === "approval_required"
            ? "approval_required"
            : err.code === "runtime_not_ready"
              ? "runtime_not_ready"
              : err.code === "validation_error" || err.code === "dependency_cycle"
                ? "invalid_input"
                : "policy_denied";
    recordMcpAudit(
      runtime,
      toolName,
      target,
      code === "unauthorized_project" ? "denied" : "failure",
      err.message,
    );
    return errorResult(code, err.message);
  }

  const msg = err instanceof Error ? err.message : String(err);
  recordMcpAudit(runtime, toolName, target, "failure", msg);
  return errorResult("internal_error", "Operation failed safely; inspect local runtime audit log.");
}

/**
 * Creates the operational AUTONOMOUS-PROJECT-RELAY MCP Server registering all 9 canonical tools
 * from @relay/contracts MCP_TOOL_REGISTRY.
 */
export function createRelayMcpServer(deps: RelayMcpServerDependencies): McpServer {
  const { runtime, registry, pipeline } = deps;
  const maxOutputBytes = deps.maxOutputBytes ?? runtime.config.maxOutputBytes;
  const autoExecute = deps.autoExecuteSubmittedTasks ?? false;

  const server = new McpServer(
    {
      name: "autonomous-project-relay",
      version: CONTRACTS_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // 1. submit_task
  server.registerTool(
    MCP_TOOL_REGISTRY.submit_task.name,
    {
      description: MCP_TOOL_REGISTRY.submit_task.description,
      inputSchema: zSubmitTaskInput,
      outputSchema: zSubmitTaskOutput,
    },
    async (args) => {
      try {
        const projectId = args.projectId as ProjectId;
        const projCheck = assertAuthorizedActiveProject(runtime, projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "submit_task", projectId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        if (!args.chatConnectionId || !args.agentId) {
          recordMcpAudit(
            runtime,
            "submit_task",
            projectId,
            "denied",
            "Project routing requires chatConnectionId and agentId",
          );
          return errorResult(
            "policy_denied",
            "MCP submit_task is blocked: chatConnectionId and agentId are required",
          );
        }

        const requiredOp = args.riskLevel === "read" ? "read" : "write";
        const workingDirCheck = runtime.authorization.verifyAccess(
          projectId,
          args.workingDir,
          requiredOp,
        );
        if (!workingDirCheck.authorized) {
          recordMcpAudit(
            runtime,
            "submit_task",
            projectId,
            "denied",
            "Working directory is outside authorized project scope",
          );
          return errorResult(
            "unauthorized_project",
            "Working directory is outside authorized project scope",
          );
        }

        const routePreview = runtime.routing.verifyDispatch({
          projectId,
          chatConnectionId: args.chatConnectionId,
          agentId: args.agentId,
          taskId: "task_preview",
          promptId: args.promptId,
          promptVersion: args.promptVersion,
          workingDir: args.workingDir,
        });
        if (!routePreview.allowed) {
          recordMcpAudit(
            runtime,
            "submit_task",
            projectId,
            "denied",
            `Routing denied: ${routePreview.code}`,
          );
          return errorResult("policy_denied", `Routing denied: ${routePreview.reason}`);
        }

        const riskLevel = mapEnumRisk(args.riskLevel);
        const task = runtime.engine.createTask(
          {
            projectId,
            agentId: (args.agentId ?? null) as AgentId | null,
            mode: mapEnumMode(args.mode),
            title: sanitizeUntrustedOutput(args.title, 200).text,
            description: sanitizeUntrustedOutput(args.description ?? "", 2_000).text,
            workingDir: args.workingDir,
            dependsOn: args.dependsOn as TaskId[],
            acceptanceCriteria: args.acceptanceCriteria,
            riskLevel,
            retryPolicy: runtime.config.defaultRetryPolicy,
            ...(args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {}),
            descriptionSanitized: true,
          },
          { actor: "mcp_client", autoQueue: true },
        );

        const promptId = args.promptId ?? `prompt_${crypto.randomUUID().replace(/-/g, "")}`;
        const promptVersion = args.promptVersion ?? "1";
        const executionId =
          args.executionId ?? `execution_${crypto.randomUUID().replace(/-/g, "")}`;
        const route = runtime.routing.verifyDispatch({
          projectId,
          chatConnectionId: args.chatConnectionId,
          agentId: args.agentId,
          taskId: task.id,
          executionId,
          promptId,
          promptVersion,
          workingDir: args.workingDir,
        });
        if (!route.allowed) {
          runtime.engine.cancelTask(task.id, `Routing denied: ${route.code}`);
          return errorResult("policy_denied", `Routing denied: ${route.reason}`);
        }
        runtime.routing.recordPromptEnvelope({
          promptId,
          promptVersion,
          contentHash: `sha256:${crypto
            .createHash("sha256")
            .update(args.description ?? "")
            .digest("hex")}`,
          projectId,
          chatConnectionId: args.chatConnectionId,
          agentId: args.agentId,
          bindingId: route.bindingId,
          taskId: task.id,
          executionId,
          validationResult: "allowed",
        });

        if (task.status === TaskStatus.Rejected) {
          recordMcpAudit(
            runtime,
            "submit_task",
            task.id,
            "denied",
            "Task workingDir rejected by authorization",
          );
          return errorResult(
            "unauthorized_project",
            "Working directory is outside authorized project scope",
          );
        }

        const requiresApproval =
          riskLevel === TaskRiskLevel.Destructive || riskLevel === TaskRiskLevel.Push;

        let finalStatus: TaskStatus = task.status;
        if (task.status === TaskStatus.Queued) {
          runtime.events.emit({
            taskId: task.id,
            type: "task.queued",
            details: `Task submitted via MCP: ${task.title}`,
            payload: { projectId, riskLevel, requiresApproval },
          });

          if (requiresApproval) {
            const evaluated = runtime.engine.evaluateQueuedTask(task.id);
            finalStatus = evaluated.status;
            if (evaluated.status === TaskStatus.AwaitingApproval) {
              runtime.events.emit({
                taskId: task.id,
                type: "task.approval_required",
                details: `High-risk task requires explicit approval (risk=${riskLevel})`,
                payload: { projectId, riskLevel },
              });
            }
          } else if (autoExecute) {
            const taskId = task.id;
            queueMicrotask(() => {
              pipeline.executeTask(taskId, { actor: "mcp_client" }).catch((err) => {
                deps.onBackgroundError?.(taskId, err);
              });
            });
          }
        }

        recordMcpAudit(
          runtime,
          "submit_task",
          task.id,
          "success",
          `Submitted task for project=${projectId} status=${finalStatus} requiresApproval=${String(requiresApproval)}`,
        );

        return okResult({
          taskId: task.id,
          status: finalStatus,
          requiresApproval,
        });
      } catch (err) {
        return handleCaughtError(runtime, "submit_task", args.projectId, err);
      }
    },
  );

  // 2. get_task_status
  server.registerTool(
    MCP_TOOL_REGISTRY.get_task_status.name,
    {
      description: MCP_TOOL_REGISTRY.get_task_status.description,
      inputSchema: zGetTaskStatusInput,
      outputSchema: zGetTaskStatusOutput,
    },
    async (args) => {
      try {
        const taskId = args.taskId as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          recordMcpAudit(runtime, "get_task_status", taskId, "failure", "Task not found");
          return errorResult("not_found", `Task '${taskId}' not found`);
        }

        const projCheck = assertAuthorizedActiveProject(runtime, task.projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "get_task_status", taskId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        recordMcpAudit(runtime, "get_task_status", taskId, "success", `status=${task.status}`);
        return okResult({
          taskId: task.id,
          projectId: task.projectId,
          status: task.status,
          attemptCount: task.attemptCount,
          updatedAt: task.updatedAt,
          riskLevel: task.riskLevel,
        });
      } catch (err) {
        return handleCaughtError(runtime, "get_task_status", args.taskId, err);
      }
    },
  );

  // 3. get_agent_report
  server.registerTool(
    MCP_TOOL_REGISTRY.get_agent_report.name,
    {
      description: MCP_TOOL_REGISTRY.get_agent_report.description,
      inputSchema: zGetAgentReportInput,
      outputSchema: zGetAgentReportOutput,
    },
    async (args) => {
      try {
        const taskId = args.taskId as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          recordMcpAudit(runtime, "get_agent_report", taskId, "failure", "Task not found");
          return errorResult("not_found", `Task '${taskId}' not found`);
        }

        const projCheck = assertAuthorizedActiveProject(runtime, task.projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "get_agent_report", taskId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        const evidence = runtime.engine.getLatestEvidence(taskId);
        if (!evidence) {
          recordMcpAudit(
            runtime,
            "get_agent_report",
            taskId,
            "failure",
            "No evidence recorded yet",
          );
          return errorResult("not_found", `No execution report available for task '${taskId}'`);
        }

        const stdoutSanitized = sanitizeUntrustedOutput(
          evidence.stdoutSanitized,
          maxOutputBytes,
        ).text;
        const stderrSanitized = sanitizeUntrustedOutput(
          evidence.stderrSanitized,
          maxOutputBytes,
        ).text;

        recordMcpAudit(
          runtime,
          "get_agent_report",
          taskId,
          "success",
          `Returned logId=${evidence.evidence.logId}`,
        );
        return okResult({
          taskId: task.id,
          logId: evidence.evidence.logId,
          stdoutSanitized,
          stderrSanitized,
          contentHash: evidence.contentHash,
          filesChanged: evidence.evidence.filesChanged,
          createdAt: evidence.createdAt,
        });
      } catch (err) {
        return handleCaughtError(runtime, "get_agent_report", args.taskId, err);
      }
    },
  );

  // 4. get_code_diff
  server.registerTool(
    MCP_TOOL_REGISTRY.get_code_diff.name,
    {
      description: MCP_TOOL_REGISTRY.get_code_diff.description,
      inputSchema: zGetCodeDiffInput,
      outputSchema: zGetCodeDiffOutput,
    },
    async (args) => {
      try {
        const taskId = args.taskId as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          recordMcpAudit(runtime, "get_code_diff", taskId, "failure", "Task not found");
          return errorResult("not_found", `Task '${taskId}' not found`);
        }

        const projCheck = assertAuthorizedActiveProject(runtime, task.projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "get_code_diff", taskId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        const evidence = runtime.engine.getLatestEvidence(taskId);
        const rawDiff = evidence?.evidence.diff;
        if (!rawDiff) {
          recordMcpAudit(runtime, "get_code_diff", taskId, "success", "hasDiff=false");
          return okResult({ taskId: task.id, hasDiff: false });
        }

        const cleanUnified = sanitizeUntrustedOutput(rawDiff.unified, maxOutputBytes).text;
        recordMcpAudit(
          runtime,
          "get_code_diff",
          taskId,
          "success",
          `hasDiff=true added=${rawDiff.added} removed=${rawDiff.removed}`,
        );
        return okResult({
          taskId: task.id,
          hasDiff: true,
          diff: {
            path: rawDiff.path,
            sha256: rawDiff.sha256,
            added: rawDiff.added,
            removed: rawDiff.removed,
            unified: cleanUnified,
          },
        });
      } catch (err) {
        return handleCaughtError(runtime, "get_code_diff", args.taskId, err);
      }
    },
  );

  // 5. get_test_results
  server.registerTool(
    MCP_TOOL_REGISTRY.get_test_results.name,
    {
      description: MCP_TOOL_REGISTRY.get_test_results.description,
      inputSchema: zGetTestResultsInput,
      outputSchema: zGetTestResultsOutput,
    },
    async (args) => {
      try {
        const taskId = args.taskId as TaskId;
        const task = runtime.engine.getTask(taskId);
        if (!task) {
          recordMcpAudit(runtime, "get_test_results", taskId, "failure", "Task not found");
          return errorResult("not_found", `Task '${taskId}' not found`);
        }

        const projCheck = assertAuthorizedActiveProject(runtime, task.projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "get_test_results", taskId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        const evidence = runtime.engine.getLatestEvidence(taskId);
        const tr = evidence?.evidence.testResults;
        if (!tr) {
          recordMcpAudit(runtime, "get_test_results", taskId, "success", "hasTestResults=false");
          return okResult({ taskId: task.id, hasTestResults: false });
        }

        const rawSanitized = tr.raw
          ? sanitizeUntrustedOutput(tr.raw, maxOutputBytes).text
          : undefined;
        recordMcpAudit(
          runtime,
          "get_test_results",
          taskId,
          "success",
          `passed=${tr.passed} failed=${tr.failed}`,
        );
        return okResult({
          taskId: task.id,
          hasTestResults: true,
          testResults: {
            total: tr.total,
            passed: tr.passed,
            failed: tr.failed,
            skipped: tr.skipped,
            durationMs: tr.durationMs,
            ...(rawSanitized !== undefined ? { raw: rawSanitized } : {}),
          },
        });
      } catch (err) {
        return handleCaughtError(runtime, "get_test_results", args.taskId, err);
      }
    },
  );

  // 6. request_correction
  server.registerTool(
    MCP_TOOL_REGISTRY.request_correction.name,
    {
      description: MCP_TOOL_REGISTRY.request_correction.description,
      inputSchema: zRequestCorrectionInput,
      outputSchema: zRequestCorrectionOutput,
    },
    async (args) => {
      try {
        const baseTaskId = args.baseTaskId as TaskId;
        const baseTask = runtime.engine.getTask(baseTaskId);
        if (!baseTask) {
          recordMcpAudit(
            runtime,
            "request_correction",
            baseTaskId,
            "failure",
            "Base task not found",
          );
          return errorResult("not_found", `Base task '${baseTaskId}' not found`);
        }

        const projCheck = assertAuthorizedActiveProject(runtime, baseTask.projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "request_correction", baseTaskId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        const correctionTask = pipeline.requestCorrection({
          baseTaskId,
          title: sanitizeUntrustedOutput(args.title, 200).text,
          description: sanitizeUntrustedOutput(args.description, 2_000).text,
          acceptanceCriteria: args.acceptanceCriteria,
          actor: "mcp_client",
        });

        recordMcpAudit(
          runtime,
          "request_correction",
          correctionTask.id,
          "success",
          `Created correction from ${baseTaskId}`,
        );
        return okResult({
          taskId: correctionTask.id,
          baseTaskId,
          status: correctionTask.status,
        });
      } catch (err) {
        return handleCaughtError(runtime, "request_correction", args.baseTaskId, err);
      }
    },
  );

  // 7. get_task_history
  server.registerTool(
    MCP_TOOL_REGISTRY.get_task_history.name,
    {
      description: MCP_TOOL_REGISTRY.get_task_history.description,
      inputSchema: zGetTaskHistoryInput,
      outputSchema: zGetTaskHistoryOutput,
    },
    async (args) => {
      try {
        const projectId = args.projectId as ProjectId;
        const projCheck = assertAuthorizedActiveProject(runtime, projectId);
        if (!projCheck.authorized) {
          recordMcpAudit(runtime, "get_task_history", projectId, "denied", projCheck.reason);
          return errorResult("unauthorized_project", projCheck.reason);
        }

        const allTasks = runtime.engine.listTasks({ projectId, limit: 1_000 });
        let startIndex = 0;
        if (args.cursor) {
          const idx = allTasks.findIndex((t) => t.id === args.cursor);
          if (idx >= 0) {
            startIndex = idx + 1;
          }
        }
        const limit = args.limit ?? 50;
        const slice = allTasks.slice(startIndex, startIndex + limit);

        recordMcpAudit(runtime, "get_task_history", projectId, "success", `count=${slice.length}`);
        return okResult({
          tasks: slice.map((t) => ({
            taskId: t.id,
            projectId: t.projectId,
            title: sanitizeUntrustedOutput(t.title, 200).text,
            status: t.status,
            riskLevel: t.riskLevel,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          })),
        });
      } catch (err) {
        return handleCaughtError(runtime, "get_task_history", args.projectId, err);
      }
    },
  );

  // 8. list_authorized_projects
  server.registerTool(
    MCP_TOOL_REGISTRY.list_authorized_projects.name,
    {
      description: MCP_TOOL_REGISTRY.list_authorized_projects.description,
      inputSchema: zListAuthorizedProjectsInput,
      outputSchema: zListAuthorizedProjectsOutput,
    },
    async (args) => {
      try {
        const allProjects = runtime.authorization.listProjects();
        const projects = args.includeRevoked
          ? allProjects
          : allProjects.filter((p) => p.status === "active");

        recordMcpAudit(
          runtime,
          "list_authorized_projects",
          "projects",
          "success",
          `count=${projects.length}`,
        );
        return okResult({ projects });
      } catch (err) {
        return handleCaughtError(runtime, "list_authorized_projects", "projects", err);
      }
    },
  );

  // 9. list_available_agents
  server.registerTool(
    MCP_TOOL_REGISTRY.list_available_agents.name,
    {
      description:
        "List probed local coding agents and their current availability and capability status.",
      inputSchema: zListAvailableAgentsInput,
      outputSchema: zListAvailableAgentsOutput,
    },
    async (args) => {
      try {
        if (registry.listProbes().length === 0) {
          await registry.probeAll(runtime);
        }
        const agents = registry.listAsAgentInfo(args.status);
        recordMcpAudit(
          runtime,
          "list_available_agents",
          "agents",
          "success",
          `count=${agents.length}`,
        );
        return okResult({ agents });
      } catch (err) {
        return handleCaughtError(runtime, "list_available_agents", "agents", err);
      }
    },
  );

  return server;
}
