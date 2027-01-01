import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type {
  AgentCapability,
  AgentId,
  AgentInfo,
  ProjectId,
  TaskId,
  TaskRiskLevel,
} from "@relay/contracts";
import {
  resolveDirectExecutableLaunch,
  sanitizeUntrustedOutput,
  type LocalRuntime,
  type ProcessExecutionOutcome,
} from "@relay/local-runtime";

const execFileAsync = promisify(execFile);

export type AgentAvailabilityStatus =
  | "INSTALLED"
  | "AVAILABLE"
  | "AUTHENTICATION_REQUIRED"
  | "CONFIGURATION_REQUIRED"
  | "UNAVAILABLE"
  | "RATE_LIMITED"
  | "BUSY"
  | "ERROR";

export type AgentErrorKind =
  | "unavailable"
  | "auth_required"
  | "config_required"
  | "rate_limited"
  | "quota_exceeded"
  | "timeout"
  | "cancelled"
  | "non_zero_exit"
  | "policy_denied"
  | "approval_required"
  | "duplicate_execution"
  | "unexpected_error";

export interface AgentProbeResult {
  agentId: AgentId;
  slug: string;
  displayName: string;
  status: AgentAvailabilityStatus;
  installed: boolean;
  executablePath: string | null;
  version?: string;
  authStatus:
    | "env_key_present_unverified"
    | "cli_login_verified"
    | "cli_login_missing"
    | "missing_env_key"
    | "unknown";
  requiredEnvKeys: readonly string[];
  reason?: string;
  capabilities: AgentCapability;
  probedAt: string;
}

export interface AgentAdapterExecutionRequest {
  taskId: TaskId;
  projectId: ProjectId;
  workingDir: string;
  prompt: string;
  riskLevel: TaskRiskLevel;
  timeoutMs?: number;
  approved?: boolean;
  requestedBy?: "user" | "mcp_client" | "runtime";
  env?: Readonly<Record<string, string | undefined>>;
  onOutput?: (stream: "stdout" | "stderr", text: string) => void;
}

export interface ParsedAgentOutput {
  summary: string;
  structuredSessionId?: string;
  rawEventsCount?: number;
}

export interface AgentExecutionReport {
  agentId: AgentId;
  slug: string;
  taskId: TaskId;
  projectId: ProjectId;
  sessionId: string | null;
  status: "completed" | "failed" | "timed_out" | "cancelled" | "blocked";
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  summary: string;
  stdout: string;
  stderr: string;
  redacted: boolean;
  truncated: boolean;
  injectionWarning: boolean;
  structuredSessionId?: string;
  errorKind?: AgentErrorKind;
  errorMessage?: string;
  outcome?: ProcessExecutionOutcome;
}

export interface CodingAgentAdapter {
  readonly id: AgentId;
  readonly slug: string;
  readonly displayName: string;
  readonly defaultBinaryName: string;
  readonly overrideEnvVar: string;
  readonly requiredEnvKeys: readonly string[];
  readonly capabilities: AgentCapability;

  probe(env?: Readonly<Record<string, string | undefined>>): Promise<AgentProbeResult>;
  registerPolicyTemplates(runtime: LocalRuntime, probeResult: AgentProbeResult): void;
  buildExecutionCommand(request: AgentAdapterExecutionRequest): {
    commandId: string;
    args: string[];
  };
  parseOutput(stdout: string, stderr: string): ParsedAgentOutput;
  execute(
    runtime: LocalRuntime,
    request: AgentAdapterExecutionRequest,
  ): Promise<AgentExecutionReport>;
}

/**
 * Resolves a real canonical executable path from either an explicit override path
 * or the host PATH without invoking any shell. Returns null if not found or invalid.
 */
export function findExecutableOnPath(
  binaryName: string,
  overridePath?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const candidates: string[] = [];

  if (overridePath && overridePath.trim().length > 0) {
    const trimmed = overridePath.trim();
    if (trimmed.includes("\0") || !path.isAbsolute(trimmed)) {
      return null;
    }
    candidates.push(trimmed);
  } else {
    const pathValue = env.PATH ?? env.Path ?? "";
    const dirs = pathValue.split(path.delimiter).filter((dir) => dir.length > 0);
    const isWin = process.platform === "win32";
    const exts = isWin
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .map((ext) => ext.trim())
          .filter(Boolean)
      : [""];

    for (const dir of dirs) {
      for (const ext of exts) {
        const candidateName =
          isWin && ext && !binaryName.toLowerCase().endsWith(ext.toLowerCase())
            ? `${binaryName}${ext}`
            : binaryName;
        candidates.push(path.join(dir, candidateName));
      }
      // Also try the exact name on Windows: extensionless Node.js shebang scripts
      // are valid targets when started through the Node executable (see
      // resolveDirectExecutableLaunch). Native .exe/.cmd candidates are tried first.
      const exactCandidate = path.join(dir, binaryName);
      if (!candidates.includes(exactCandidate)) {
        candidates.push(exactCandidate);
      }
    }
  }

  for (const candidate of candidates) {
    try {
      const real =
        typeof fs.realpathSync.native === "function"
          ? fs.realpathSync.native(candidate)
          : fs.realpathSync(candidate);
      const stat = fs.statSync(real);
      if (!stat.isFile()) {
        continue;
      }
      if (process.platform !== "win32") {
        fs.accessSync(real, fs.constants.X_OK);
      }
      return real;
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * Probes an executable's version safely using execFile (shell: false, 5s timeout).
 * Never exposes secrets or throws raw stack traces.
 */
export async function probeVersionSafe(
  executablePath: string,
  args: readonly string[] = ["--version"],
  timeoutMs = 5_000,
): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    // Use the same shell-free launch strategy as ProcessSupervisor so Windows can
    // probe Node-shebang scripts without enabling a shell.
    const launch = resolveDirectExecutableLaunch(executablePath, args);
    const { stdout, stderr } = await execFileAsync(launch.command, launch.args, {
      shell: false,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 16_384,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        USERPROFILE: process.env.USERPROFILE ?? "",
        SystemRoot: process.env.SystemRoot ?? "",
      },
    });
    const combined = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
    const firstLine = combined.split(/\r?\n/)[0] ?? "";
    const clean = sanitizeUntrustedOutput(firstLine, 256).text.trim();
    return { ok: true, ...(clean ? { version: clean } : {}) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const clean = sanitizeUntrustedOutput(msg, 256).text.trim();
    return { ok: false, error: clean || "Version probe failed" };
  }
}

export function classifyAgentFailure(
  stdout: string,
  stderr: string,
  exitCode: number | null,
  status: string,
): AgentErrorKind {
  if (status === "timed_out") {
    return "timeout";
  }
  if (status === "terminated") {
    return "cancelled";
  }
  const combined = `${stdout}\n${stderr}`.toLowerCase();
  if (/quota|insufficient_quota|billing|exceeded your current quota/.test(combined)) {
    return "quota_exceeded";
  }
  if (/rate.?limit|too many requests|\b429\b/.test(combined)) {
    return "rate_limited";
  }
  if (
    /unauthorized|invalid.?api.?key|authentication|not logged in|please log in|\b401\b|\b403\b/.test(
      combined,
    )
  ) {
    return "auth_required";
  }
  if (/missing.*api.?key|configuration required|not configured/.test(combined)) {
    return "config_required";
  }
  if (exitCode !== null && exitCode !== 0) {
    return "non_zero_exit";
  }
  return "unexpected_error";
}

export function mapAvailabilityToAgentInfoStatus(
  status: AgentAvailabilityStatus,
): AgentInfo["status"] {
  switch (status) {
    case "AVAILABLE":
    case "INSTALLED":
    case "BUSY":
    case "AUTHENTICATION_REQUIRED":
    case "CONFIGURATION_REQUIRED":
    case "RATE_LIMITED":
      return "probed";
    case "UNAVAILABLE":
      return "not_installed";
    case "ERROR":
    default:
      return "error";
  }
}
