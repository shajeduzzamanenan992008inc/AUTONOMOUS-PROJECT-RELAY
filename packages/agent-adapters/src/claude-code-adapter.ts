import { TaskRiskLevel } from "@relay/contracts";
import type { CommandTemplate } from "@relay/local-runtime";
import { BaseCliAgentAdapter, type BaseCliAdapterOptions } from "./base-cli-adapter.js";
import type { AgentAdapterExecutionRequest, ParsedAgentOutput } from "./types.js";

/**
 * Adapter for the official Claude Code CLI (`claude`).
 * Verified documented non-interactive flags:
 * - Probe: `claude --version`
 * - Exec:  `claude -p <prompt> --output-format json`
 */
export class ClaudeCodeAdapter extends BaseCliAgentAdapter {
  public readonly id = "agent_claude-code" as const;
  public readonly slug = "claude-code";
  public readonly displayName = "Claude Code CLI";
  public readonly defaultBinaryName = "claude";
  public readonly overrideEnvVar = "RELAY_CLAUDE_BIN";
  public readonly requiredEnvKeys = ["ANTHROPIC_API_KEY"] as const;

  constructor(options: BaseCliAdapterOptions = {}) {
    super(options);
  }

  protected getAuthenticationProbeArgs(): readonly string[] {
    return ["auth", "status"];
  }

  protected parseAuthenticationProbe(stdout: string, stderr: string): boolean | undefined {
    const combined = `${stdout}\n${stderr}`.trim();
    try {
      const parsed = JSON.parse(combined) as Record<string, unknown>;
      return parsed.loggedIn === true;
    } catch {
      return /logged[ -]?in/i.test(combined);
    }
  }

  protected createPolicyTemplates(executablePath: string): readonly CommandTemplate[] {
    const common = {
      executable: executablePath,
      allowedArgPatterns: [/^(-p|--output-format|json)$/],
      maxTimeoutMs: this.maxTimeoutMs,
      promptArgIndices: [1],
      maxPromptArgBytes: 65_536,
      inheritedSecretEnvKeys: this.requiredEnvKeys,
    };

    return [
      {
        ...common,
        id: "agent.claude-code.read",
        requiredOp: "read",
        riskLevel: TaskRiskLevel.Read,
      },
      {
        ...common,
        id: "agent.claude-code.exec",
        requiredOp: "write",
        riskLevel: TaskRiskLevel.Write,
      },
    ];
  }

  public buildExecutionCommand(request: AgentAdapterExecutionRequest): {
    commandId: string;
    args: string[];
  } {
    const commandId = this.isReadOnlyRisk(request.riskLevel)
      ? "agent.claude-code.read"
      : "agent.claude-code.exec";
    return {
      commandId,
      args: ["-p", request.prompt, "--output-format", "json"],
    };
  }

  public parseOutput(stdout: string, stderr: string): ParsedAgentOutput {
    const trimmed = stdout.trim();
    if (trimmed.length > 0) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        const resultText =
          typeof parsed.result === "string"
            ? parsed.result
            : typeof parsed.message === "string"
              ? parsed.message
              : trimmed;
        const sessionId = typeof parsed.session_id === "string" ? parsed.session_id : undefined;
        return {
          summary: resultText,
          ...(sessionId ? { structuredSessionId: sessionId } : {}),
          rawEventsCount: 1,
        };
      } catch {
        return { summary: trimmed };
      }
    }
    return { summary: stderr.trim() || "No output returned by Claude Code CLI." };
  }
}
