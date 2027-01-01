import type { AgentCapability, AgentId, AgentInfo } from "@relay/contracts";
import type { LocalRuntime } from "@relay/local-runtime";
import { ClaudeCodeAdapter } from "./claude-code-adapter.js";
import { CodexAdapter } from "./codex-adapter.js";
import { GeminiCliAdapter } from "./gemini-cli-adapter.js";
import {
  mapAvailabilityToAgentInfoStatus,
  type AgentProbeResult,
  type CodingAgentAdapter,
} from "./types.js";

export interface AgentSelectionCriteria {
  preferredAgentId?: AgentId | null;
  requiresDiff?: boolean;
  requiresTestResults?: boolean;
  requiresResume?: boolean;
}

export interface AgentRegistryEntry {
  adapter: CodingAgentAdapter;
  probe: AgentProbeResult | null;
  busyTaskId: string | null;
}

export class AgentRegistry {
  private readonly entries = new Map<AgentId, AgentRegistryEntry>();
  private readonly disabled = new Set<AgentId>();

  constructor(adapters: readonly CodingAgentAdapter[] = []) {
    for (const adapter of adapters) {
      this.register(adapter);
    }
  }

  public register(adapter: CodingAgentAdapter): void {
    this.entries.set(adapter.id, {
      adapter,
      probe: null,
      busyTaskId: null,
    });
  }

  public setEnabled(agentId: AgentId, enabled: boolean): void {
    if (enabled) {
      this.disabled.delete(agentId);
    } else {
      this.disabled.add(agentId);
    }
  }

  public isEnabled(agentId: AgentId): boolean {
    return !this.disabled.has(agentId);
  }

  public get(agentId: AgentId): CodingAgentAdapter | undefined {
    return this.entries.get(agentId)?.adapter;
  }

  public getProbe(agentId: AgentId): AgentProbeResult | null {
    return this.entries.get(agentId)?.probe ?? null;
  }

  public list(): CodingAgentAdapter[] {
    return [...this.entries.values()].map((entry) => entry.adapter);
  }

  public listProbes(): AgentProbeResult[] {
    return [...this.entries.values()]
      .map((entry) => entry.probe)
      .filter((probe): probe is AgentProbeResult => probe !== null);
  }

  public listAvailable(): AgentProbeResult[] {
    return [...this.entries.values()]
      .filter(
        (entry) =>
          !this.disabled.has(entry.adapter.id) &&
          entry.probe?.status === "AVAILABLE" &&
          entry.busyTaskId === null,
      )
      .map((entry) => entry.probe!)
      .filter(Boolean);
  }

  public listUnavailable(): AgentProbeResult[] {
    return [...this.entries.values()]
      .filter((entry) => !entry.probe || entry.probe.status !== "AVAILABLE")
      .map((entry) => entry.probe)
      .filter((probe): probe is AgentProbeResult => probe !== null);
  }

  public isBusy(agentId: AgentId): boolean {
    const entry = this.entries.get(agentId);
    return Boolean(entry?.busyTaskId);
  }

  public markBusy(agentId: AgentId, taskId: string): void {
    const entry = this.entries.get(agentId);
    if (entry) {
      entry.busyTaskId = taskId;
    }
  }

  public markIdle(agentId: AgentId, taskId?: string): void {
    const entry = this.entries.get(agentId);
    if (!entry) {
      return;
    }
    if (!taskId || entry.busyTaskId === taskId) {
      entry.busyTaskId = null;
    }
  }

  public async probeAll(
    runtime?: LocalRuntime,
    envOverride?: Readonly<Record<string, string | undefined>>,
  ): Promise<AgentProbeResult[]> {
    const results: AgentProbeResult[] = [];
    for (const entry of this.entries.values()) {
      const probe = await entry.adapter.probe(envOverride);
      entry.probe = probe;

      if (runtime) {
        if (probe.installed && probe.executablePath) {
          entry.adapter.registerPolicyTemplates(runtime, probe);
        }

        runtime.events.emit({
          type: "agent.detected",
          details: `Probed ${probe.displayName}: ${probe.status}`,
          payload: {
            agentId: probe.agentId,
            slug: probe.slug,
            status: probe.status,
            installed: probe.installed,
            version: probe.version ?? null,
            authStatus: probe.authStatus,
          },
        });

        if (probe.status === "AVAILABLE") {
          runtime.events.emit({
            type: "agent.available",
            details: `${probe.displayName} is available`,
            payload: {
              agentId: probe.agentId,
              slug: probe.slug,
              version: probe.version ?? null,
            },
          });
        } else {
          runtime.events.emit({
            type: "agent.unavailable",
            details: probe.reason ?? `${probe.displayName} is ${probe.status}`,
            payload: {
              agentId: probe.agentId,
              slug: probe.slug,
              status: probe.status,
              authStatus: probe.authStatus,
            },
          });
        }
      }

      results.push(probe);
    }
    return results;
  }

  public listAsAgentInfo(filterStatus?: AgentInfo["status"]): AgentInfo[] {
    const list: AgentInfo[] = [];
    for (const entry of this.entries.values()) {
      const probe = entry.probe;
      const mappedStatus: AgentInfo["status"] = probe
        ? mapAvailabilityToAgentInfoStatus(entry.busyTaskId ? "BUSY" : probe.status)
        : "not_installed";

      if (filterStatus && mappedStatus !== filterStatus) {
        continue;
      }

      list.push({
        id: entry.adapter.id,
        slug: entry.adapter.slug,
        displayName: entry.adapter.displayName,
        binaryPath: probe?.executablePath ?? entry.adapter.defaultBinaryName,
        status: mappedStatus,
        capabilities: probe?.capabilities ?? entry.adapter.capabilities,
        ...(probe?.probedAt ? { lastProbedAt: probe.probedAt } : {}),
      });
    }
    return list;
  }

  public getCapabilities(agentId: AgentId): AgentCapability | undefined {
    const entry = this.entries.get(agentId);
    if (!entry) {
      return undefined;
    }
    return entry.probe?.capabilities ?? entry.adapter.capabilities;
  }

  public selectAgent(criteria: AgentSelectionCriteria = {}): CodingAgentAdapter | null {
    if (criteria.preferredAgentId) {
      const preferred = this.entries.get(criteria.preferredAgentId);
      if (
        preferred &&
        this.isEnabled(preferred.adapter.id) &&
        preferred.probe?.status === "AVAILABLE" &&
        preferred.busyTaskId === null &&
        this.matchesCapabilities(preferred.adapter.capabilities, criteria)
      ) {
        return preferred.adapter;
      }
      return null;
    }

    for (const entry of this.entries.values()) {
      if (
        this.isEnabled(entry.adapter.id) &&
        entry.probe?.status === "AVAILABLE" &&
        entry.busyTaskId === null &&
        this.matchesCapabilities(entry.adapter.capabilities, criteria)
      ) {
        return entry.adapter;
      }
    }

    return null;
  }

  private matchesCapabilities(
    capabilities: AgentCapability,
    criteria: AgentSelectionCriteria,
  ): boolean {
    if (criteria.requiresDiff && !capabilities.supportsDiff) {
      return false;
    }
    if (criteria.requiresTestResults && !capabilities.supportsTestResults) {
      return false;
    }
    if (criteria.requiresResume && !capabilities.supportsResume) {
      return false;
    }
    return true;
  }
}

export interface DefaultAdaptersOptions {
  claudeExecutablePath?: string;
  codexExecutablePath?: string;
  geminiExecutablePath?: string;
  maxOutputBytes?: number;
  maxTimeoutMs?: number;
  probeTimeoutMs?: number;
  env?: Readonly<Record<string, string | undefined>>;
}

export function createDefaultAgentAdapters(
  options: DefaultAdaptersOptions = {},
): CodingAgentAdapter[] {
  return [
    new ClaudeCodeAdapter({
      executablePath: options.claudeExecutablePath,
      maxOutputBytes: options.maxOutputBytes,
      maxTimeoutMs: options.maxTimeoutMs,
      probeTimeoutMs: options.probeTimeoutMs,
      env: options.env,
    }),
    new CodexAdapter({
      executablePath: options.codexExecutablePath,
      maxOutputBytes: options.maxOutputBytes,
      maxTimeoutMs: options.maxTimeoutMs,
      probeTimeoutMs: options.probeTimeoutMs,
      env: options.env,
    }),
    new GeminiCliAdapter({
      executablePath: options.geminiExecutablePath,
      maxOutputBytes: options.maxOutputBytes,
      maxTimeoutMs: options.maxTimeoutMs,
      probeTimeoutMs: options.probeTimeoutMs,
      env: options.env,
    }),
  ];
}
