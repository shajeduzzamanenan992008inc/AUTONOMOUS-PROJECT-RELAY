#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  AgentRegistry,
  TaskExecutionPipeline,
  createDefaultAgentAdapters,
} from "@relay/agent-adapters";
import {
  AutonomousOrchestrator,
  NotificationService,
  PromptRegistry,
  RequirementRegistry,
  ReviewEngine,
  startRelayApiServer,
} from "@relay/autonomy";
import {
  createLocalRuntime,
  setSecureSecret,
  getSecureSecret,
  deleteSecureSecret,
} from "@relay/local-runtime";

export interface RelayDashboardOptions {
  dbPath?: string;
  host?: string;
  port?: number;
  authToken?: string;
  env?: Readonly<Record<string, string | undefined>>;
}

export async function createRelayDashboard(options: RelayDashboardOptions = {}) {
  const env = options.env ?? process.env;
  const dbPath =
    options.dbPath ??
    (env.RELAY_DB_PATH?.trim()
      ? path.resolve(env.RELAY_DB_PATH.trim())
      : path.resolve(process.cwd(), ".relay", "relay.db"));
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const runtime = createLocalRuntime({
    config: { databasePath: dbPath },
  });

  const registry = new AgentRegistry(
    createDefaultAgentAdapters({
      ...(env.RELAY_CLAUDE_BIN?.trim()
        ? { claudeExecutablePath: env.RELAY_CLAUDE_BIN.trim() }
        : {}),
      ...(env.RELAY_CODEX_BIN?.trim() ? { codexExecutablePath: env.RELAY_CODEX_BIN.trim() } : {}),
      ...(env.RELAY_GEMINI_BIN?.trim()
        ? { geminiExecutablePath: env.RELAY_GEMINI_BIN.trim() }
        : {}),
    }),
  );
  await registry.probeAll(runtime, env);

  const pipeline = new TaskExecutionPipeline(runtime, registry, { env });
  const requirements = new RequirementRegistry(runtime.database);
  const reviews = new ReviewEngine(runtime, requirements);
  const prompts = new PromptRegistry(runtime.database);
  const notifications = new NotificationService(runtime, {
    env,
    telegramCredentialStore: {
      setSecret: setSecureSecret,
      getSecret: getSecureSecret,
      deleteSecret: deleteSecureSecret,
    },
  });
  notifications.attachToRuntime();
  const orchestrator = new AutonomousOrchestrator({
    runtime,
    executor: pipeline,
    requirements,
    reviews,
    prompts,
    notifications,
  });

  const api = await startRelayApiServer({
    runtime,
    registry,
    pipeline,
    orchestrator,
    requirements,
    reviews,
    prompts,
    notifications,
    host: options.host ?? env.RELAY_API_HOST ?? "127.0.0.1",
    port: options.port ?? (env.RELAY_API_PORT ? Number.parseInt(env.RELAY_API_PORT, 10) : 3200),
    ...(env.RELAY_HTTPS_CERT_PATH?.trim()
      ? { httpsCertPath: path.resolve(env.RELAY_HTTPS_CERT_PATH.trim()) }
      : {}),
    ...(env.RELAY_HTTPS_KEY_PATH?.trim()
      ? { httpsKeyPath: path.resolve(env.RELAY_HTTPS_KEY_PATH.trim()) }
      : {}),
    ...((options.authToken ?? env.RELAY_API_TOKEN)
      ? { authToken: options.authToken ?? env.RELAY_API_TOKEN }
      : {}),
  });

  return {
    runtime,
    registry,
    pipeline,
    requirements,
    reviews,
    prompts,
    notifications,
    orchestrator,
    api,
    async close(): Promise<void> {
      notifications.detachFromRuntime();
      await api.close();
      runtime.close();
    },
  };
}

async function main(): Promise<void> {
  const dashboard = await createRelayDashboard();
  // Token is printed only to the local operator console, never written to logs or DB.
  process.stdout.write(
    `Relay dashboard listening on ${dashboard.api.baseUrl}/dashboard\n` +
      `Access token (local session): ${dashboard.api.token}\n`,
  );
  const shutdown = () => {
    void dashboard.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const currentPath = path.resolve(fileURLToPath(import.meta.url));
if (invokedPath === currentPath) {
  main().catch((err) => {
    process.stderr.write(
      `Failed to start Relay dashboard: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  });
}
