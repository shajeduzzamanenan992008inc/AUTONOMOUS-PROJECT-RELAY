import { TaskRiskLevel, type AgentCapability, type AgentId } from "@relay/contracts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  resolveDirectExecutableLaunch,
  sanitizeUntrustedOutput,
  SupervisorError,
  type CommandTemplate,
  type LocalRuntime,
} from "@relay/local-runtime";
import {
  classifyAgentFailure,
  findExecutableOnPath,
  probeVersionSafe,
  type AgentAdapterExecutionRequest,
  type AgentErrorKind,
  type AgentExecutionReport,
  type AgentProbeResult,
  type CodingAgentAdapter,
  type ParsedAgentOutput,
} from "./types.js";

export interface BaseCliAdapterOptions {
  /** Optional explicit binary path override (must be absolute). */
  executablePath?: string;
  /** Optional maximum output size in bytes (default 262_144). */
  maxOutputBytes?: number;
  /** Optional timeout for CLI execution in ms (default 120_000). */
  maxTimeoutMs?: number;
  /** Optional version probe timeout in ms (default 5_000). */
  probeTimeoutMs?: number;
  /** Optional host environment snapshot override for testing. */
  env?: Readonly<Record<string, string | undefined>>;
}

export abstract class BaseCliAgentAdapter implements CodingAgentAdapter {
  public abstract readonly id: AgentId;
  public abstract readonly slug: string;
  public abstract readonly displayName: string;
  public abstract readonly defaultBinaryName: string;
  public abstract readonly overrideEnvVar: string;
  public abstract readonly requiredEnvKeys: readonly string[];

  protected readonly maxOutputBytes: number;
  protected readonly maxTimeoutMs: number;
  protected readonly probeTimeoutMs: number;
  protected readonly explicitExecutablePath?: string;
  protected readonly baseEnv?: Readonly<Record<string, string | undefined>>;
  protected lastProbe: AgentProbeResult | null = null;

  constructor(options: BaseCliAdapterOptions = {}) {
    this.maxOutputBytes = options.maxOutputBytes ?? 262_144;
    this.maxTimeoutMs = options.maxTimeoutMs ?? 120_000;
    this.probeTimeoutMs = options.probeTimeoutMs ?? 5_000;
    this.explicitExecutablePath = options.executablePath;
    this.baseEnv = options.env;
  }

  public get capabilities(): AgentCapability {
    return {
      supportsDiff: true,
      supportsTestResults: false,
      supportsResume: false,
      supportsTimeout: true,
      maxOutputBytes: this.maxOutputBytes,
      ...(this.lastProbe?.version ? { version: this.lastProbe.version } : {}),
    };
  }

  protected getProbeArgs(): readonly string[] {
    return ["--version"];
  }

  protected getAuthenticationProbeArgs(): readonly string[] | null {
    return null;
  }

  protected parseAuthenticationProbe(stdout: string, stderr: string): boolean | undefined {
    void stdout;
    void stderr;
    return undefined;
  }

  private async probeCliAuthentication(executablePath: string): Promise<boolean | undefined> {
    const args = this.getAuthenticationProbeArgs();
    if (!args) {
      return undefined;
    }

    const execFileAsync = promisify(execFile);
    try {
      const launch = resolveDirectExecutableLaunch(executablePath, [...args]);
      const result = await execFileAsync(launch.command, launch.args, {
        shell: false,
        windowsHide: true,
        timeout: this.probeTimeoutMs,
        maxBuffer: 16_384,
        env: {
          PATH: process.env.PATH ?? "",
          HOME: process.env.HOME ?? "",
          USERPROFILE: process.env.USERPROFILE ?? "",
          SystemRoot: process.env.SystemRoot ?? "",
        },
      });
      return this.parseAuthenticationProbe(result.stdout ?? "", result.stderr ?? "");
    } catch {
      return false;
    }
  }

  protected abstract createPolicyTemplates(executablePath: string): readonly CommandTemplate[];

  public abstract buildExecutionCommand(request: AgentAdapterExecutionRequest): {
    commandId: string;
    args: string[];
  };

  public abstract parseOutput(stdout: string, stderr: string): ParsedAgentOutput;

  public async probe(
    envOverride?: Readonly<Record<string, string | undefined>>,
  ): Promise<AgentProbeResult> {
    const env = envOverride ?? this.baseEnv ?? process.env;
    const probedAt = new Date().toISOString();
    const overridePath = this.explicitExecutablePath ?? env[this.overrideEnvVar];
    const resolved = findExecutableOnPath(this.defaultBinaryName, overridePath, env);

    if (!resolved) {
      const result: AgentProbeResult = {
        agentId: this.id,
        slug: this.slug,
        displayName: this.displayName,
        status: "UNAVAILABLE",
        installed: false,
        executablePath: null,
        authStatus: this.hasAnyRequiredEnvKey(env)
          ? "env_key_present_unverified"
          : "missing_env_key",
        requiredEnvKeys: this.requiredEnvKeys,
        reason: overridePath
          ? `Configured executable path from ${this.overrideEnvVar} is missing, relative, or not executable`
          : `CLI binary '${this.defaultBinaryName}' was not found on PATH`,
        capabilities: this.capabilities,
        probedAt,
      };
      this.lastProbe = result;
      return result;
    }

    const versionCheck = await probeVersionSafe(resolved, this.getProbeArgs(), this.probeTimeoutMs);
    if (!versionCheck.ok) {
      const result: AgentProbeResult = {
        agentId: this.id,
        slug: this.slug,
        displayName: this.displayName,
        status: "ERROR",
        installed: true,
        executablePath: resolved,
        authStatus: "unknown",
        requiredEnvKeys: this.requiredEnvKeys,
        reason: versionCheck.error ?? "Executable version probe failed",
        capabilities: this.capabilities,
        probedAt,
      };
      this.lastProbe = result;
      return result;
    }

    const hasEnvKey = this.hasAnyRequiredEnvKey(env);
    const cliLoginVerified = hasEnvKey ? undefined : await this.probeCliAuthentication(resolved);
    const authenticated = hasEnvKey || cliLoginVerified === true;
    const authStatus = hasEnvKey
      ? ("env_key_present_unverified" as const)
      : cliLoginVerified === true
        ? ("cli_login_verified" as const)
        : cliLoginVerified === false
          ? ("cli_login_missing" as const)
          : ("missing_env_key" as const);
    const reason = hasEnvKey
      ? `CLI found and version probed; API key env var (${this.requiredEnvKeys.join(" or ")}) is present (remote validity not verified)`
      : cliLoginVerified === true
        ? "CLI found, version probed, and an existing CLI login session was verified"
        : cliLoginVerified === false
          ? "CLI found and version probed, but no existing CLI login session was detected"
          : `CLI found and version probed, but none of [${this.requiredEnvKeys.join(", ")}] is set in environment`;
    const result: AgentProbeResult = {
      agentId: this.id,
      slug: this.slug,
      displayName: this.displayName,
      status: authenticated ? "AVAILABLE" : "CONFIGURATION_REQUIRED",
      installed: true,
      executablePath: resolved,
      ...(versionCheck.version ? { version: versionCheck.version } : {}),
      authStatus,
      requiredEnvKeys: this.requiredEnvKeys,
      reason,
      capabilities: {
        ...this.capabilities,
        ...(versionCheck.version ? { version: versionCheck.version } : {}),
      },
      probedAt,
    };
    this.lastProbe = result;
    return result;
  }

  public registerPolicyTemplates(runtime: LocalRuntime, probeResult: AgentProbeResult): void {
    if (!probeResult.installed || !probeResult.executablePath) {
      return;
    }
    const templates = this.createPolicyTemplates(probeResult.executablePath);
    for (const template of templates) {
      runtime.policy.registerTemplate(template);
    }
  }

  public async execute(
    runtime: LocalRuntime,
    request: AgentAdapterExecutionRequest,
  ): Promise<AgentExecutionReport> {
    const startMs = Date.now();
    const effectiveEnv = request.env ?? this.baseEnv ?? process.env;
    const probeResult = await this.probe(effectiveEnv);

    if (!probeResult.installed || !probeResult.executablePath) {
      return {
        agentId: this.id,
        slug: this.slug,
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: null,
        status: "blocked",
        exitCode: null,
        signal: null,
        durationMs: Date.now() - startMs,
        summary: `${this.displayName} is unavailable on this host.`,
        stdout: "",
        stderr: "",
        redacted: false,
        truncated: false,
        injectionWarning: false,
        errorKind: "unavailable",
        errorMessage: probeResult.reason ?? `${this.displayName} executable not found`,
      };
    }

    if (probeResult.status === "ERROR") {
      return {
        agentId: this.id,
        slug: this.slug,
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: null,
        status: "failed",
        exitCode: null,
        signal: null,
        durationMs: Date.now() - startMs,
        summary: `${this.displayName} failed executable verification.`,
        stdout: "",
        stderr: "",
        redacted: false,
        truncated: false,
        injectionWarning: false,
        errorKind: "unavailable",
        errorMessage: probeResult.reason ?? "CLI probe failed",
      };
    }

    if (probeResult.status === "CONFIGURATION_REQUIRED") {
      return {
        agentId: this.id,
        slug: this.slug,
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: null,
        status: "blocked",
        exitCode: null,
        signal: null,
        durationMs: Date.now() - startMs,
        summary: `${this.displayName} requires environment configuration before execution.`,
        stdout: "",
        stderr: "",
        redacted: false,
        truncated: false,
        injectionWarning: false,
        errorKind: "config_required",
        errorMessage: probeResult.reason ?? "Required API key env var is not configured",
      };
    }

    // Ensure policy templates reflect the verified canonical executable path.
    this.registerPolicyTemplates(runtime, probeResult);

    // Sanitize prompt defensively before passing to CLI so secrets never leak into args_json.
    const cleanPrompt = sanitizeUntrustedOutput(request.prompt, 65_536);
    const { commandId, args } = this.buildExecutionCommand({
      ...request,
      prompt: cleanPrompt.text,
    });

    try {
      const outcome = await runtime.supervisor.execute({
        taskId: request.taskId,
        projectId: request.projectId,
        agentId: this.id,
        commandId,
        executable: probeResult.executablePath,
        args,
        workingDir: request.workingDir,
        env: effectiveEnv,
        timeoutMs: Math.min(request.timeoutMs ?? this.maxTimeoutMs, this.maxTimeoutMs),
        approved: request.approved,
        requestedBy: request.requestedBy ?? "runtime",
        onOutput: request.onOutput,
      });

      const parsed = this.parseOutput(outcome.stdout, outcome.stderr);
      const cleanSummary = sanitizeUntrustedOutput(parsed.summary, 4_096);
      const sessionStatus = outcome.session.status;

      let reportStatus: AgentExecutionReport["status"];
      let errorKind: AgentErrorKind | undefined;
      let errorMessage: string | undefined;

      if (sessionStatus === "completed" && outcome.session.exitCode === 0) {
        reportStatus = "completed";
      } else if (sessionStatus === "timed_out") {
        reportStatus = "timed_out";
        errorKind = "timeout";
        errorMessage = outcome.session.errorMessage ?? "Agent execution timed out";
      } else if (sessionStatus === "terminated") {
        reportStatus = "cancelled";
        errorKind = "cancelled";
        errorMessage = outcome.session.errorMessage ?? "Agent execution was cancelled";
      } else {
        reportStatus = "failed";
        errorKind = classifyAgentFailure(
          outcome.stdout,
          outcome.stderr,
          outcome.session.exitCode,
          sessionStatus,
        );
        errorMessage =
          outcome.session.errorMessage ??
          (outcome.stderr.trim()
            ? sanitizeUntrustedOutput(outcome.stderr.trim(), 512).text
            : `${this.displayName} exited with code ${String(outcome.session.exitCode)}`);
      }

      return {
        agentId: this.id,
        slug: this.slug,
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: outcome.session.id,
        status: reportStatus,
        exitCode: outcome.session.exitCode,
        signal: outcome.session.signal,
        durationMs: outcome.session.durationMs ?? Date.now() - startMs,
        summary: cleanSummary.text,
        stdout: outcome.stdout,
        stderr: outcome.stderr,
        redacted: outcome.redacted || cleanSummary.redacted || cleanPrompt.redacted,
        truncated: outcome.session.truncated || cleanSummary.truncated,
        injectionWarning: outcome.injectionWarning || cleanSummary.injectionWarning,
        ...(parsed.structuredSessionId ? { structuredSessionId: parsed.structuredSessionId } : {}),
        ...(errorKind ? { errorKind } : {}),
        ...(errorMessage ? { errorMessage } : {}),
        outcome,
      };
    } catch (err) {
      if (err instanceof SupervisorError) {
        const mappedKind: AgentErrorKind =
          err.code === "approval_required"
            ? "approval_required"
            : err.code === "duplicate_execution"
              ? "duplicate_execution"
              : "policy_denied";
        return {
          agentId: this.id,
          slug: this.slug,
          taskId: request.taskId,
          projectId: request.projectId,
          sessionId: null,
          status: "blocked",
          exitCode: null,
          signal: null,
          durationMs: Date.now() - startMs,
          summary: `${this.displayName} execution blocked by runtime policy.`,
          stdout: "",
          stderr: "",
          redacted: false,
          truncated: false,
          injectionWarning: false,
          errorKind: mappedKind,
          errorMessage: sanitizeUntrustedOutput(err.message, 512).text,
        };
      }

      const message = err instanceof Error ? err.message : String(err);
      return {
        agentId: this.id,
        slug: this.slug,
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: null,
        status: "failed",
        exitCode: null,
        signal: null,
        durationMs: Date.now() - startMs,
        summary: `${this.displayName} execution failed unexpectedly.`,
        stdout: "",
        stderr: "",
        redacted: false,
        truncated: false,
        injectionWarning: false,
        errorKind: "unexpected_error",
        errorMessage: sanitizeUntrustedOutput(message, 512).text,
      };
    }
  }

  protected isReadOnlyRisk(riskLevel: TaskRiskLevel): boolean {
    return riskLevel === TaskRiskLevel.Read;
  }

  private hasAnyRequiredEnvKey(env: Readonly<Record<string, string | undefined>>): boolean {
    if (this.requiredEnvKeys.length === 0) {
      return true;
    }
    return this.requiredEnvKeys.some((key) => {
      const value = env[key];
      return typeof value === "string" && value.trim().length > 0;
    });
  }
}
