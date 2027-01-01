#!/usr/bin/env node
import path from "node:path";
import {
  AgentRegistry,
  createDefaultAgentAdapters,
  TaskExecutionPipeline,
} from "@relay/agent-adapters";
import { createLocalRuntime } from "@relay/local-runtime";
import { loadMcpServerConfigFromEnv } from "./config.js";
import { createRelayMcpServer } from "./server.js";
import { startLoopbackHttpServer, startStdioServer } from "./transports.js";

async function main(): Promise<void> {
  const config = loadMcpServerConfigFromEnv(process.env);
  const runtime = createLocalRuntime({
    config: {
      databasePath: config.dbPath,
      maxOutputBytes: config.maxOutputBytes,
    },
  });

  // Register explicitly opted-in authorized project directories from RELAY_AUTHORIZED_PROJECTS.
  for (const projectPath of config.authorizedProjects) {
    const resolved = path.resolve(projectPath);
    const alreadyExists = runtime.authorization.listProjects().some((p) => p.realpath === resolved);
    if (!alreadyExists) {
      try {
        runtime.authorization.registerProject({
          path: resolved,
          allowedOps: ["read", "write", "exec"],
          consentConfirmed: true,
          grantedBy: "env:RELAY_AUTHORIZED_PROJECTS",
        });
      } catch (err) {
        process.stderr.write(
          `[relay-mcp-server] Skipped project '${resolved}': ${err instanceof Error ? err.message : String(err)}\n`,
        );
      }
    }
  }

  const registry = new AgentRegistry(
    createDefaultAgentAdapters({
      claudeExecutablePath: config.claudeExecutablePath,
      codexExecutablePath: config.codexExecutablePath,
      geminiExecutablePath: config.geminiExecutablePath,
      maxOutputBytes: config.maxOutputBytes,
    }),
  );

  await registry.probeAll(runtime);
  const pipeline = new TaskExecutionPipeline(runtime, registry);

  const shutdown = async () => {
    try {
      await runtime.supervisor.terminateAll();
    } finally {
      runtime.close();
    }
  };

  if (config.transport === "http") {
    if (!config.authToken) {
      process.stderr.write(
        "[relay-mcp-server] Warning: RELAY_MCP_TOKEN is not set. Loopback HTTP endpoint is unauthenticated; set RELAY_MCP_TOKEN for local protection.\n",
      );
    }
    const handle = await startLoopbackHttpServer({
      createServer: () =>
        createRelayMcpServer({
          runtime,
          registry,
          pipeline,
          maxOutputBytes: config.maxOutputBytes,
          autoExecuteSubmittedTasks: config.autoExecuteSubmittedTasks,
        }),
      host: config.mcpHost,
      port: config.mcpPort,
      authToken: config.authToken,
      ...(config.httpsCertPath ? { httpsCertPath: config.httpsCertPath } : {}),
      ...(config.httpsKeyPath ? { httpsKeyPath: config.httpsKeyPath } : {}),
    });
    process.stderr.write(
      `[relay-mcp-server] Listening on ${config.httpsCertPath && config.httpsKeyPath ? "https" : "http"}://${handle.host}:${handle.port}/mcp (loopback only)\n`,
    );

    const stopHttp = () => {
      void handle.close().finally(() => {
        void shutdown().finally(() => process.exit(0));
      });
    };
    process.once("SIGINT", stopHttp);
    process.once("SIGTERM", stopHttp);
    return;
  }

  const server = createRelayMcpServer({
    runtime,
    registry,
    pipeline,
    maxOutputBytes: config.maxOutputBytes,
    autoExecuteSubmittedTasks: config.autoExecuteSubmittedTasks,
  });

  await startStdioServer(server, shutdown);
  process.stderr.write("[relay-mcp-server] Ready on stdio transport\n");
}

main().catch((err) => {
  process.stderr.write(
    `[relay-mcp-server] Fatal startup error: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
