import { TaskRiskLevel } from "@relay/contracts";
import type { CommandTemplate } from "@relay/local-runtime";
import { BaseCliAgentAdapter, type BaseCliAdapterOptions } from "./base-cli-adapter.js";
import type { AgentAdapterExecutionRequest, ParsedAgentOutput } from "./types.js";

/**
 * Adapter for the official OpenAI Codex CLI (`codex`).
 * Verified documented non-interactive flags:
 * - Probe: `codex --version`
 * - Exec:  `codex exec --json --sandbox <read-only|workspace-write> <prompt>`
 */
export class CodexAdapter extends BaseCliAgentAdapter {
  public readonly id = "agent_codex" as const;
  public readonly slug = "codex";
  public readonly displayName = "OpenAI Codex CLI";
  public readonly defaultBinaryName = "codex";
  public readonly overrideEnvVar = "RELAY_CODEX_BIN";
  public readonly requiredEnvKeys = ["OPENAI_API_KEY"] as const;

  constructor(options: BaseCliAdapterOptions = {}) {
    super(options);
  }

  protected getAuthenticationProbeArgs(): readonly string[] {
    return ["login", "status"];
  }

  protected parseAuthenticationProbe(stdout: string, stderr: string): boolean | undefined {
    const combined = `${stdout}\n${stderr}`.trim();
    if (!combined) {
      return false;
    }
    return /logged in/i.test(combined);
  }

  protected createPolicyTemplates(executablePath: string): readonly CommandTemplate[] {
    return [
      {
        id: "agent.codex.read",
        executable: executablePath,
        allowedArgPatterns: [/^(exec|--json|--sandbox|read-only)$/],
        requiredOp: "read",
        riskLevel: TaskRiskLevel.Read,
        maxTimeoutMs: this.maxTimeoutMs,
        promptArgIndices: [4],
        maxPromptArgBytes: 65_536,
        inheritedSecretEnvKeys: this.requiredEnvKeys,
      },
      {
        id: "agent.codex.exec",
        executable: executablePath,
        allowedArgPatterns: [/^(exec|--json|--sandbox|read-only|workspace-write)$/],
        requiredOp: "write",
        riskLevel: TaskRiskLevel.Write,
        maxTimeoutMs: this.maxTimeoutMs,
        promptArgIndices: [4],
        maxPromptArgBytes: 65_536,
        inheritedSecretEnvKeys: this.requiredEnvKeys,
      },
    ];
  }

  public buildExecutionCommand(request: AgentAdapterExecutionRequest): {
    commandId: string;
    args: string[];
  } {
    const isRead = this.isReadOnlyRisk(request.riskLevel);
    return {
      commandId: isRead ? "agent.codex.read" : "agent.codex.exec",
      args: [
        "exec",
        "--json",
        "--sandbox",
        isRead ? "read-only" : "workspace-write",
        request.prompt,
      ],
    };
  }

  public parseOutput(stdout: string, stderr: string): ParsedAgentOutput {
    const lines = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    let eventCount = 0;
    let sessionId: string | undefined;
    const messageFragments: string[] = [];

    for (const line of lines) {
      try {
        const event = JSON.parse(line) as Record<string, unknown>;
        eventCount++;
        if (typeof event.thread_id === "string" && !sessionId) {
          sessionId = event.thread_id;
        } else if (typeof event.session_id === "string" && !sessionId) {
          sessionId = event.session_id;
        }
        if (typeof event.message === "string") {
          messageFragments.push(event.message);
        } else if (
          event.item &&
          typeof event.item === "object" &&
          typeof (event.item as Record<string, unknown>).text === "string"
        ) {
          messageFragments.push((event.item as Record<string, unknown>).text as string);
        } else if (typeof event.text === "string") {
          messageFragments.push(event.text);
        }
      } catch {
        // Non-JSON line; keep ignored unless no JSON messages exist.
      }
    }

    if (eventCount > 0) {
      return {
        summary:
          messageFragments.length > 0
            ? messageFragments.join("\n")
            : `Processed ${eventCount} Codex JSONL event(s).`,
        ...(sessionId ? { structuredSessionId: sessionId } : {}),
        rawEventsCount: eventCount,
      };
    }

    const fallback = stdout.trim() || stderr.trim();
    return { summary: fallback || "No output returned by OpenAI Codex CLI." };
  }
}
