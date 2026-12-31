import { TaskRiskLevel } from "@relay/contracts";
import type { CommandTemplate } from "@relay/local-runtime";
import { BaseCliAgentAdapter, type BaseCliAdapterOptions } from "./base-cli-adapter.js";
import type { AgentAdapterExecutionRequest, ParsedAgentOutput } from "./types.js";

/**
 * Adapter for the official Gemini CLI (`gemini`).
 * Verified documented non-interactive flags:
 * - Probe: `gemini --version`
 * - Exec:  `gemini -p <prompt> --output-format json`
 */
export class GeminiCliAdapter extends BaseCliAgentAdapter {
  public readonly id = "agent_gemini-cli" as const;
  public readonly slug = "gemini-cli";
  public readonly displayName = "Gemini CLI";
  public readonly defaultBinaryName = "gemini";
  public readonly overrideEnvVar = "RELAY_GEMINI_BIN";
  public readonly requiredEnvKeys = ["GEMINI_API_KEY", "GOOGLE_API_KEY"] as const;

  constructor(options: BaseCliAdapterOptions = {}) {
    super(options);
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
        id: "agent.gemini-cli.read",
        requiredOp: "read",
        riskLevel: TaskRiskLevel.Read,
      },
      {
        ...common,
        id: "agent.gemini-cli.exec",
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
      ? "agent.gemini-cli.read"
      : "agent.gemini-cli.exec";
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
        const responseText =
          typeof parsed.response === "string"
            ? parsed.response
            : typeof parsed.result === "string"
              ? parsed.result
              : typeof parsed.message === "string"
                ? parsed.message
                : trimmed;
        const sessionId = typeof parsed.session_id === "string" ? parsed.session_id : undefined;
        return {
          summary: responseText,
          ...(sessionId ? { structuredSessionId: sessionId } : {}),
          rawEventsCount: 1,
        };
      } catch {
        return { summary: trimmed };
      }
    }
    return { summary: stderr.trim() || "No output returned by Gemini CLI." };
  }
}
