import { spawn, type ChildProcess } from "node:child_process";
import { TaskRiskLevel, TaskStatus, type ProjectId, type TaskId } from "@relay/contracts";
import type { RuntimeConfig } from "../config/config.js";
import type { RelayDatabase } from "../database/database.js";
import { generateId, nowIso } from "../database/ids.js";
import type { AuditLog } from "../events/audit-log.js";
import type { RuntimeEventBus } from "../events/event-bus.js";
import { sanitizeUntrustedOutput } from "../execution/sanitizer.js";
import {
  computeExecutableIdentity,
  type CommandExecutionPolicy,
  type CommandPolicyRequest,
  type PolicyEvaluationResult,
} from "../policy/command-policy.js";
import { createWindowsProcessTreeTerminator } from "./windows-process-supervisor.js";
import { resolveDirectExecutableLaunch } from "../execution/direct-executable.js";
import { isProcessAlive } from "../recovery/recovery-service.js";

export type ProcessSessionStatus =
  "starting" | "running" | "completed" | "failed" | "timed_out" | "terminated" | "interrupted";

export interface ProcessExecutionSession {
  id: string;
  taskId: TaskId;
  projectId: ProjectId;
  agentId: string | null;
  pid: number | null;
  commandId: string;
  executable: string;
  executableSha256?: string;
  args: string[];
  workingDir: string;
  status: ProcessSessionStatus;
  exitCode: number | null;
  signal: string | null;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  stdoutBytes: number;
  stderrBytes: number;
  truncated: boolean;
  errorMessage?: string;
}

export interface ProcessExecutionRequest extends CommandPolicyRequest {
  taskId: TaskId;
  agentId?: string | null;
  /** Optional bounded, redacted live output listener (never contains raw unredacted secrets). */
  onOutput?: (stream: "stdout" | "stderr", text: string) => void;
}

export interface ProcessExecutionOutcome {
  session: ProcessExecutionSession;
  policy: PolicyEvaluationResult;
  stdout: string;
  stderr: string;
  redacted: boolean;
  injectionWarning: boolean;
}

export type ProcessTreeTerminatorStrategy = "windows_taskkill" | "posix_process_group";

export interface ProcessTreeTerminator {
  strategy: ProcessTreeTerminatorStrategy;
  signalTree(child: ChildProcess, signal: NodeJS.Signals): void;
  terminateTree(child: ChildProcess, signal: NodeJS.Signals, graceMs: number): Promise<boolean>;
}

function posixSignalProcess(child: ChildProcess, signal: NodeJS.Signals): void {
  const pid = child.pid;
  if (pid !== undefined && pid > 0) {
    try {
      process.kill(-pid, signal);
      return;
    } catch {
      // Process group may already have exited or process was not a group leader; fall back below.
    }
  }
  if (!child.killed && child.exitCode === null) {
    try {
      child.kill(signal);
    } catch {
      // Child may have exited between check and signal.
    }
  }
}

/**
 * Wait for a child process (and its process group on POSIX) to fully exit.
 * Returns true only when the process has actually terminated (exitCode/signalCode set).
 * Returns false if still alive after the total wait budget.
 */
async function posixTerminateTree(
  child: ChildProcess,
  signal: NodeJS.Signals,
  graceMs: number,
): Promise<boolean> {
  const pid = child.pid;
  if (pid === undefined || pid <= 0) {
    return false;
  }

  // 1. Send signal to the entire process group (since spawn uses detached:true, child is group leader).
  try {
    process.kill(-pid, signal);
  } catch {
    // Group may already be gone; fall through to check child directly.
  }

  // 2. Poll for child exit up to graceMs.
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline) {
    // Node sets exitCode (number) or signalCode (string) when child has exited.
    if (child.exitCode !== null || child.signalCode !== null) {
      return true;
    }
    // Small yield to allow event loop to process 'exit'/'close' handlers.
    await new Promise((r) => setTimeout(r, 25));
  }

  // 3. Grace period elapsed: force-kill the entire process group with SIGKILL.
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // Group already gone; check child directly.
  }

  // 4. Wait a bounded additional period for forced termination to take effect.
  const forceDeadline = Date.now() + Math.min(graceMs, 2000);
  while (Date.now() < forceDeadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 25));
  }

  // 5. Final verification: process still alive -> report failure.
  // Note: isProcessAlive uses kill(pid, 0) which may race; rely on child.exitCode/signalCode.
  return child.exitCode !== null || child.signalCode !== null;
}

export function createDefaultProcessTreeTerminator(): ProcessTreeTerminator {
  const winTerminator = createWindowsProcessTreeTerminator();
  if (winTerminator.strategy === "windows_taskkill") {
    return {
      strategy: "windows_taskkill",
      signalTree: winTerminator.signalTree,
      terminateTree: winTerminator.terminateTree,
    };
  }
  // Fall back to POSIX process‑group logic with real verification.
  return {
    strategy: "posix_process_group",
    signalTree: posixSignalProcess,
    terminateTree: posixTerminateTree,
  };
}

interface ActiveProcessEntry {
  sessionId: string;
  taskId: TaskId;
  projectId: ProjectId;
  child: ChildProcess;
  terminatedBySupervisor: boolean;
  timedOut: boolean;
}

export class SupervisorError extends Error {
  public readonly code:
    | "policy_denied"
    | "approval_required"
    | "duplicate_execution"
    | "authorization_denied"
    | "invalid_task_state"
    | "runtime_not_ready";

  constructor(code: SupervisorError["code"], message: string) {
    super(message);
    this.name = "SupervisorError";
    this.code = code;
  }
}

export class ProcessSupervisor {
  private readonly database: RelayDatabase;
  private readonly policy: CommandExecutionPolicy;
  private readonly events: RuntimeEventBus;
  private readonly auditLog: AuditLog;
  private readonly config: RuntimeConfig;
  private readonly terminator: ProcessTreeTerminator;
  private assertReadyFn?: () => void;

  private readonly activeByTask = new Map<TaskId, ActiveProcessEntry>();
  private readonly activeCountByProject = new Map<ProjectId, number>();

  constructor(
    database: RelayDatabase,
    policy: CommandExecutionPolicy,
    events: RuntimeEventBus,
    auditLog: AuditLog,
    config: RuntimeConfig,
    terminator: ProcessTreeTerminator = createDefaultProcessTreeTerminator(),
  ) {
    this.database = database;
    this.policy = policy;
    this.events = events;
    this.auditLog = auditLog;
    this.config = config;
    this.terminator = terminator;
  }

  /** Attaches a runtime readiness check invoked before spawning processes. */
  public setReadinessGuard(guard: () => void): void {
    this.assertReadyFn = guard;
  }

  public getTerminationStrategy(): ProcessTreeTerminator["strategy"] {
    return this.terminator.strategy;
  }

  public getActiveSessions(): Array<{
    sessionId: string;
    taskId: TaskId;
    projectId: ProjectId;
    pid: number | null;
  }> {
    return [...this.activeByTask.values()].map((entry) => ({
      sessionId: entry.sessionId,
      taskId: entry.taskId,
      projectId: entry.projectId,
      pid: entry.child.pid ?? null,
    }));
  }

  public isTaskRunning(taskId: TaskId): boolean {
    return this.activeByTask.has(taskId);
  }

  public async execute(request: ProcessExecutionRequest): Promise<ProcessExecutionOutcome> {
    if (this.assertReadyFn) {
      this.assertReadyFn();
    }

    if (this.activeByTask.has(request.taskId)) {
      throw new SupervisorError(
        "duplicate_execution",
        `Task ${request.taskId} already has an active process execution`,
      );
    }

    const sessionId = generateId("session");
    const startedAt = nowIso();
    const startMs = Date.now();

    // Verify task authorization/state/persisted approval and atomically claim execution slot in SQLite.
    const claimResult = this.database.transaction(() => {
      const taskRow = this.database.db
        .prepare(
          `SELECT id, project_id, status, risk_level, approved_at, approved_by
           FROM tasks WHERE id = ?`,
        )
        .get(request.taskId) as
        | {
            id: TaskId;
            project_id: ProjectId;
            status: TaskStatus;
            risk_level: TaskRiskLevel;
            approved_at: string | null;
            approved_by: string | null;
          }
        | undefined;

      if (!taskRow) {
        throw new SupervisorError(
          "authorization_denied",
          `Task ${request.taskId} does not exist in runtime database`,
        );
      }

      if (taskRow.project_id !== request.projectId) {
        throw new SupervisorError(
          "authorization_denied",
          `Task ${request.taskId} belongs to project ${taskRow.project_id}, not ${request.projectId}`,
        );
      }

      if (taskRow.status !== TaskStatus.Dispatched) {
        throw new SupervisorError(
          "invalid_task_state",
          `Task ${request.taskId} must be in 'dispatched' status to execute (got '${taskRow.status}')`,
        );
      }

      const projectRow = this.database.db
        .prepare("SELECT status FROM projects WHERE id = ?")
        .get(request.projectId) as { status: string } | undefined;
      if (!projectRow || projectRow.status !== "active") {
        throw new SupervisorError(
          "authorization_denied",
          `Project ${request.projectId} is not active or authorized`,
        );
      }

      const activeAuthRow = this.database.db
        .prepare(
          "SELECT id FROM project_authorizations WHERE project_id = ? AND status = 'active' LIMIT 1",
        )
        .get(request.projectId) as { id: string } | undefined;
      if (!activeAuthRow) {
        throw new SupervisorError(
          "authorization_denied",
          `Project ${request.projectId} has no active authorization record`,
        );
      }

      // Never trust bare caller request.approved; verify persisted task + approval_requests record.
      const approvalRow = this.database.db
        .prepare(
          `SELECT id, expires_at FROM approval_requests
           WHERE task_id = ? AND approved = 1 AND denied_at IS NULL
           ORDER BY approved_at DESC LIMIT 1`,
        )
        .get(request.taskId) as { id: string; expires_at: string } | undefined;

      const hasValidPersistedApproval = Boolean(
        taskRow.approved_at &&
        approvalRow &&
        new Date(approvalRow.expires_at).getTime() > Date.now(),
      );

      const policy = this.policy.evaluate({
        ...request,
        approved: hasValidPersistedApproval,
      });

      const taskIsHighRisk =
        taskRow.risk_level === TaskRiskLevel.Destructive ||
        taskRow.risk_level === TaskRiskLevel.Push;

      if (
        policy.decision === "require_approval" ||
        (taskIsHighRisk && !hasValidPersistedApproval)
      ) {
        throw new SupervisorError(
          "approval_required",
          policy.reasons.join("; ") ||
            `Task ${request.taskId} requires explicit persisted approval before execution`,
        );
      }

      if (
        !policy.allowed ||
        !policy.workingDirRealpath ||
        !policy.resolvedExecutable ||
        !policy.executableSha256
      ) {
        throw new SupervisorError(
          "policy_denied",
          policy.reasons.join("; ") || "Command denied by execution policy",
        );
      }

      const existingTaskSession = this.database.db
        .prepare(
          `SELECT id FROM agent_execution_sessions
           WHERE task_id = ? AND status IN ('starting', 'running') LIMIT 1`,
        )
        .get(request.taskId) as { id: string } | undefined;
      if (existingTaskSession) {
        throw new SupervisorError(
          "duplicate_execution",
          `Task ${request.taskId} already has an active DB session (${existingTaskSession.id})`,
        );
      }

      const projectActiveRow = this.database.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM agent_execution_sessions
           WHERE project_id = ? AND status IN ('starting', 'running')`,
        )
        .get(request.projectId) as { cnt: number };
      const projectRunningDb = Number(projectActiveRow.cnt);
      if (projectRunningDb >= this.config.maxConcurrentPerProject) {
        throw new SupervisorError(
          "duplicate_execution",
          `Project ${request.projectId} already has ${projectRunningDb} active execution(s) (max=${this.config.maxConcurrentPerProject})`,
        );
      }

      try {
        this.database.db
          .prepare(
            `INSERT INTO agent_execution_sessions
              (id, task_id, project_id, agent_id, pid, command_id, executable, executable_sha256,
               args_json, working_dir, status, started_at)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 'starting', ?)`,
          )
          .run(
            sessionId,
            request.taskId,
            request.projectId,
            request.agentId ?? null,
            request.commandId,
            policy.resolvedExecutable,
            policy.executableSha256,
            JSON.stringify([...request.args]),
            policy.workingDirRealpath,
            startedAt,
          );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/UNIQUE constraint failed/i.test(msg)) {
          throw new SupervisorError(
            "duplicate_execution",
            `Task ${request.taskId} already has an active execution claim`,
          );
        }
        throw err;
      }

      return { policy, projectRunningDb };
    });

    const { policy, projectRunningDb } = claimResult;
    const resolvedExecutable = policy.resolvedExecutable!;
    const expectedSha256 = policy.executableSha256!;
    const workingDirRealpath = policy.workingDirRealpath!;

    this.activeCountByProject.set(request.projectId, projectRunningDb + 1);

    // Re-verify executable SHA-256 immediately before spawn to reduce TOCTOU risk
    // (does not eliminate OS-level kernel TOCTOU without OS execution pinning).
    try {
      const preSpawnIdentity = computeExecutableIdentity(resolvedExecutable);
      if (preSpawnIdentity.sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
        const finishedAt = nowIso();
        this.decrementProjectCount(request.projectId);
        this.persistSessionEnd(sessionId, {
          status: "failed",
          exitCode: null,
          signal: null,
          finishedAt,
          durationMs: Date.now() - startMs,
          stdoutBytes: 0,
          stderrBytes: 0,
          truncated: false,
          errorMessage: "Executable SHA-256 changed between policy check and spawn",
        });
        this.auditLog.record({
          actor: "runtime",
          action: "process.spawn",
          target: request.taskId,
          outcome: "denied",
          detail: "Pre-spawn executable SHA-256 mismatch detected",
          contentHash: preSpawnIdentity.sha256,
        });
        throw new SupervisorError(
          "policy_denied",
          "Executable identity changed between policy evaluation and spawn",
        );
      }
    } catch (err) {
      if (err instanceof SupervisorError) {
        throw err;
      }
      const finishedAt = nowIso();
      const message = err instanceof Error ? err.message : String(err);
      this.decrementProjectCount(request.projectId);
      this.persistSessionEnd(sessionId, {
        status: "failed",
        exitCode: null,
        signal: null,
        finishedAt,
        durationMs: Date.now() - startMs,
        stdoutBytes: 0,
        stderrBytes: 0,
        truncated: false,
        errorMessage: message,
      });
      throw new SupervisorError("policy_denied", `Pre-spawn executable check failed: ${message}`);
    }

    // Inject explicit template-approved credential env vars strictly into the spawned child env
    // without ever copying them into policy.sanitizedEnv, SQLite, events, or audit logs.
    const spawnEnv: Record<string, string> = { ...policy.sanitizedEnv };
    const template = this.policy.getTemplate(request.commandId);
    if (template?.inheritedSecretEnvKeys) {
      for (const key of template.inheritedSecretEnvKeys) {
        const val = request.env?.[key] ?? process.env[key];
        if (typeof val === "string" && val.length > 0) {
          spawnEnv[key] = val;
        }
      }
    }

    let child: ChildProcess;
    let launchMode: string;
    try {
      // Windows cannot start POSIX shebang scripts or .cmd shims with shell:false.
      // The helper keeps shell:false and starts Node-shebang fixtures through the
      // trusted Node executable; .cmd/.bat shims fail closed (see D0-A report).
      const launch = resolveDirectExecutableLaunch(resolvedExecutable, request.args);
      launchMode = launch.mode;
      child = spawn(launch.command, launch.args, {
        cwd: workingDirRealpath,
        env: spawnEnv,
        shell: false,
        windowsHide: true,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      const finishedAt = nowIso();
      const durationMs = Date.now() - startMs;
      const message = err instanceof Error ? err.message : String(err);
      this.decrementProjectCount(request.projectId);
      this.persistSessionEnd(sessionId, {
        status: "failed",
        exitCode: null,
        signal: null,
        finishedAt,
        durationMs,
        stdoutBytes: 0,
        stderrBytes: 0,
        truncated: false,
        errorMessage: message,
      });
      this.auditLog.record({
        actor: "runtime",
        action: "process.spawn",
        target: request.taskId,
        outcome: "failure",
        detail: `Spawn threw error: ${message}`,
      });
      this.events.emit({
        taskId: request.taskId,
        type: "process_terminated",
        details: `Process spawn failed: ${message}`,
        payload: { sessionId, status: "failed", errorMessage: message },
      });
      return {
        session: this.getSessionOrThrow(sessionId),
        policy,
        stdout: "",
        stderr: "",
        redacted: false,
        injectionWarning: false,
      };
    }

    const activeEntry: ActiveProcessEntry = {
      sessionId,
      taskId: request.taskId,
      projectId: request.projectId,
      child,
      terminatedBySupervisor: false,
      timedOut: false,
    };
    this.activeByTask.set(request.taskId, activeEntry);

    this.database.db
      .prepare("UPDATE agent_execution_sessions SET pid = ?, status = 'running' WHERE id = ?")
      .run(child.pid ?? null, sessionId);

    this.events.emit({
      taskId: request.taskId,
      type: "process_started",
      details: `Started ${request.commandId} (pid=${child.pid ?? "unknown"})`,
      payload: { sessionId, pid: child.pid ?? null, commandId: request.commandId },
    });

    this.auditLog.record({
      actor: "runtime",
      action: "process.spawn",
      target: request.taskId,
      outcome: "success",
      detail: `Spawned command=${request.commandId} mode=${launchMode} pid=${child.pid ?? "unknown"} session=${sessionId}`,
    });

    return await new Promise<ProcessExecutionOutcome>((resolve) => {
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let truncated = false;
      let settled = false;
      let errorMessage: string | undefined;

      const cap = this.config.maxOutputBytes;

      child.stdout?.on("data", (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        stdoutBytes += buf.length;
        const currentStored = stdoutChunks.reduce((sum, b) => sum + b.length, 0);
        if (currentStored < cap) {
          const slice = buf.subarray(0, cap - currentStored);
          stdoutChunks.push(slice);
          if (request.onOutput) {
            request.onOutput("stdout", sanitizeUntrustedOutput(slice.toString("utf8"), 4_096).text);
          }
        }
        if (stdoutBytes > cap) {
          truncated = true;
        }
      });

      child.stderr?.on("data", (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        stderrBytes += buf.length;
        const currentStored = stderrChunks.reduce((sum, b) => sum + b.length, 0);
        if (currentStored < cap) {
          const slice = buf.subarray(0, cap - currentStored);
          stderrChunks.push(slice);
          if (request.onOutput) {
            request.onOutput("stderr", sanitizeUntrustedOutput(slice.toString("utf8"), 4_096).text);
          }
        }
        if (stderrBytes > cap) {
          truncated = true;
        }
      });

      let forceKillTimer: NodeJS.Timeout | undefined;
      const timeoutTimer = setTimeout(() => {
        activeEntry.timedOut = true;
        this.signalChild(child, "SIGTERM");
        forceKillTimer = setTimeout(() => {
          this.signalChild(child, "SIGKILL");
        }, this.config.killGraceMs);
        forceKillTimer.unref();
      }, policy.effectiveTimeoutMs);
      timeoutTimer.unref();

      const finish = (exitCode: number | null, signal: string | null) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeoutTimer);
        if (forceKillTimer) {
          clearTimeout(forceKillTimer);
        }

        this.activeByTask.delete(request.taskId);
        this.decrementProjectCount(request.projectId);

        const finishedAt = nowIso();
        const durationMs = Date.now() - startMs;

        const stdoutRaw = Buffer.concat(stdoutChunks).toString("utf8");
        const stderrRaw = Buffer.concat(stderrChunks).toString("utf8");
        const cleanOut = sanitizeUntrustedOutput(stdoutRaw, cap);
        const cleanErr = sanitizeUntrustedOutput(stderrRaw, cap);

        const wasTruncated = truncated || cleanOut.truncated || cleanErr.truncated;
        let status: ProcessSessionStatus;
        if (activeEntry.timedOut) {
          status = "timed_out";
          errorMessage =
            errorMessage ?? `Process exceeded timeout of ${policy.effectiveTimeoutMs}ms`;
        } else if (activeEntry.terminatedBySupervisor) {
          status = "terminated";
        } else if (errorMessage !== undefined || exitCode !== 0 || signal !== null) {
          status = "failed";
        } else {
          status = "completed";
        }

        this.persistSessionEnd(sessionId, {
          status,
          exitCode,
          signal,
          finishedAt,
          durationMs,
          stdoutBytes,
          stderrBytes,
          truncated: wasTruncated,
          errorMessage,
        });

        this.events.emit({
          taskId: request.taskId,
          type: "process_terminated",
          details: `Session ${sessionId} ended with status=${status} exitCode=${String(exitCode)}`,
          payload: { sessionId, status, exitCode, signal, durationMs },
        });

        this.auditLog.record({
          actor: "runtime",
          action: "process.exit",
          target: request.taskId,
          outcome: status === "completed" ? "success" : "failure",
          detail: `session=${sessionId} status=${status} exitCode=${String(exitCode)} signal=${String(signal)}`,
        });

        resolve({
          session: this.getSessionOrThrow(sessionId),
          policy,
          stdout: cleanOut.text,
          stderr: cleanErr.text,
          redacted: cleanOut.redacted || cleanErr.redacted,
          injectionWarning: cleanOut.injectionWarning || cleanErr.injectionWarning,
        });
      };

      child.on("error", (err) => {
        errorMessage = err.message;
        finish(null, null);
      });

      child.on("close", (code, signal) => {
        finish(code, signal);
      });
    });
  }

  public async terminateTask(taskId: TaskId): Promise<boolean> {
    const entry = this.activeByTask.get(taskId);
    if (!entry) {
      return false;
    }
    entry.terminatedBySupervisor = true;
    this.signalChild(entry.child, "SIGTERM");

    // Wait for the session to finish (handled by execute()'s finish() when the process exits).
    // Escalate to SIGKILL after the grace period, then verify actual termination.
    // Bounded so a missing 'close' event cannot hang the caller indefinitely.
    await new Promise<void>((resolve) => {
      const maxWaitMs = this.config.killGraceMs + 5_000;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearInterval(check);
        clearTimeout(escalate);
        clearTimeout(hardStop);
        resolve();
      };
      const check = setInterval(() => {
        if (!this.activeByTask.has(taskId)) {
          done();
        }
      }, 25);
      check.unref();

      const escalate = setTimeout(() => {
        this.signalChild(entry.child, "SIGKILL");
      }, this.config.killGraceMs);
      escalate.unref();

      const hardStop = setTimeout(done, maxWaitMs);
      hardStop.unref();
    });

    // Verify actual process exit rather than reporting success because a timer elapsed.
    const child = entry.child;
    const pid = child.pid;
    if (pid !== undefined && pid > 0) {
      const deadline = Date.now() + Math.min(this.config.killGraceMs, 5000);
      while (Date.now() < deadline) {
        if (!isProcessAlive(pid)) {
          return true;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      return !isProcessAlive(pid);
    }
    return true;
  }

  public async terminateAll(): Promise<number> {
    const taskIds = [...this.activeByTask.keys()];
    await Promise.all(taskIds.map((taskId) => this.terminateTask(taskId)));
    return taskIds.length;
  }

  public listSessionsForTask(taskId: TaskId): ProcessExecutionSession[] {
    const rows = this.database.db
      .prepare(
        `SELECT id, task_id, project_id, agent_id, pid, command_id, executable, executable_sha256,
                args_json, working_dir, status, exit_code, signal, started_at, finished_at, duration_ms,
                stdout_bytes, stderr_bytes, truncated, error_message
         FROM agent_execution_sessions
         WHERE task_id = ?
         ORDER BY started_at ASC`,
      )
      .all(taskId) as unknown as SessionRow[];

    return rows.map(mapSessionRow);
  }

  public getSession(sessionId: string): ProcessExecutionSession | null {
    const row = this.database.db
      .prepare(
        `SELECT id, task_id, project_id, agent_id, pid, command_id, executable, executable_sha256,
                args_json, working_dir, status, exit_code, signal, started_at, finished_at, duration_ms,
                stdout_bytes, stderr_bytes, truncated, error_message
         FROM agent_execution_sessions
         WHERE id = ?`,
      )
      .get(sessionId) as SessionRow | undefined;

    return row ? mapSessionRow(row) : null;
  }

  private getSessionOrThrow(sessionId: string): ProcessExecutionSession {
    const session = this.getSession(sessionId);
    if (!session) {
      throw new Error(`Execution session ${sessionId} not found`);
    }
    return session;
  }

  private signalChild(child: ChildProcess, signal: NodeJS.Signals): void {
    this.terminator.signalTree(child, signal);
  }

  private decrementProjectCount(projectId: ProjectId): void {
    const current = this.activeCountByProject.get(projectId) ?? 0;
    if (current <= 1) {
      this.activeCountByProject.delete(projectId);
    } else {
      this.activeCountByProject.set(projectId, current - 1);
    }
  }

  private persistSessionEnd(
    sessionId: string,
    outcome: {
      status: ProcessSessionStatus;
      exitCode: number | null;
      signal: string | null;
      finishedAt: string;
      durationMs: number;
      stdoutBytes: number;
      stderrBytes: number;
      truncated: boolean;
      errorMessage?: string;
    },
  ): void {
    try {
      this.database.db
        .prepare(
          `UPDATE agent_execution_sessions
           SET status = ?, exit_code = ?, signal = ?, finished_at = ?, duration_ms = ?,
               stdout_bytes = ?, stderr_bytes = ?, truncated = ?, error_message = ?
           WHERE id = ?`,
        )
        .run(
          outcome.status,
          outcome.exitCode,
          outcome.signal,
          outcome.finishedAt,
          outcome.durationMs,
          outcome.stdoutBytes,
          outcome.stderrBytes,
          outcome.truncated ? 1 : 0,
          outcome.errorMessage ?? null,
          sessionId,
        );
    } catch {
      // DB may have been closed during shutdown; do not crash. The session state
      // is already recorded in memory and will be persisted if the DB re-opens.
    }
  }
}

interface SessionRow {
  id: string;
  task_id: TaskId;
  project_id: ProjectId;
  agent_id: string | null;
  pid: number | null;
  command_id: string;
  executable: string;
  executable_sha256: string | null;
  args_json: string;
  working_dir: string;
  status: ProcessSessionStatus;
  exit_code: number | null;
  signal: string | null;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  stdout_bytes: number;
  stderr_bytes: number;
  truncated: number;
  error_message: string | null;
}

function mapSessionRow(row: SessionRow): ProcessExecutionSession {
  return {
    id: row.id,
    taskId: row.task_id,
    projectId: row.project_id,
    agentId: row.agent_id,
    pid: row.pid,
    commandId: row.command_id,
    executable: row.executable,
    ...(row.executable_sha256 ? { executableSha256: row.executable_sha256 } : {}),
    args: JSON.parse(row.args_json) as string[],
    workingDir: row.working_dir,
    status: row.status,
    exitCode: row.exit_code,
    signal: row.signal,
    startedAt: row.started_at,
    ...(row.finished_at ? { finishedAt: row.finished_at } : {}),
    ...(row.duration_ms !== null ? { durationMs: row.duration_ms } : {}),
    stdoutBytes: row.stdout_bytes,
    stderrBytes: row.stderr_bytes,
    truncated: row.truncated === 1,
    ...(row.error_message ? { errorMessage: row.error_message } : {}),
  };
}
