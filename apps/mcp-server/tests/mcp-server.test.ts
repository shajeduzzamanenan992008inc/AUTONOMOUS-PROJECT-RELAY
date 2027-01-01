import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MCP_TOOL_NAMES } from "@relay/contracts";
import {
  AgentRegistry,
  ClaudeCodeAdapter,
  CodexAdapter,
  GeminiCliAdapter,
  TaskExecutionPipeline,
} from "@relay/agent-adapters";
import { createLocalRuntime, type LocalRuntime } from "@relay/local-runtime";
import { createRelayMcpServer, startLoopbackHttpServer } from "../src/index.js";

function writeExecutableScript(dir: string, name: string, jsBody: string): string {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, `#!/usr/bin/env node\n${jsBody}\n`, { encoding: "utf8", mode: 0o755 });
  fs.chmodSync(filePath, 0o755);
  return fs.realpathSync(filePath);
}

function initTempGitRepo(dir: string): void {
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Relay MCP Test"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "app.txt"), "hello\n", "utf8");
  execFileSync("git", ["add", "app.txt"], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "initial"], { cwd: dir });
}

function parseToolJson(result: unknown): Record<string, unknown> {
  const res = result as { content: Array<{ type: string; text?: string }> };
  const text = res.content[0]?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

describe("@relay/mcp-server", () => {
  let tempRoot: string;
  let binDir: string;
  let projectDir: string;
  let runtime: LocalRuntime;
  let projectId: string;
  let connectionId: string;
  let registry: AgentRegistry;
  let pipeline: TaskExecutionPipeline;
  let client: Client;
  let serverClose: () => Promise<void>;

  beforeEach(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "relay-mcp-test-"));
    binDir = path.join(tempRoot, "bin");
    projectDir = path.join(tempRoot, "repo");
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(projectDir, { recursive: true });
    initTempGitRepo(projectDir);

    const fakeClaude = writeExecutableScript(
      binDir,
      "claude",
      `
      if (process.argv.includes("--version")) { console.log("claude 2.1.0"); process.exit(0); }
      const fs = require("node:fs");
      const path = require("node:path");
      fs.writeFileSync(path.join(process.cwd(), "app.txt"), "hello\\nworld\\n");
      console.log(JSON.stringify({ result: "Updated app.txt key=" + (process.env.ANTHROPIC_API_KEY || ""), session_id: "sess_mcp_1" }));
      `,
    );

    runtime = createLocalRuntime({
      config: {
        databasePath: path.join(tempRoot, "relay.db"),
        maxOutputBytes: 4_096,
      },
    });

    const project = runtime.authorization.registerProject({
      path: projectDir,
      displayName: "MCP Repo",
      allowedOps: ["read", "write", "exec"],
      consentConfirmed: true,
      grantedBy: "vitest",
    });
    projectId = project.id;
    const connection = runtime.routing.createConnection({
      name: "Local MCP Test",
      transport: "stdio",
      authMode: "mcp_profile",
      createdBy: "vitest",
    });
    connectionId = String(connection.connection_id);
    runtime.routing.createBinding({
      projectId,
      chatConnectionId: connectionId,
      agentId: "agent_claude-code",
      routingPolicy: "exclusive",
      createdBy: "vitest",
    });

    const env = { ANTHROPIC_API_KEY: "sk-ant-api03-MCPSECRETVALUE1234567890" };
    registry = new AgentRegistry([
      new ClaudeCodeAdapter({ executablePath: fakeClaude, env }),
      new CodexAdapter({ executablePath: path.join(binDir, "missing-codex"), env: {} }),
      new GeminiCliAdapter({ executablePath: path.join(binDir, "missing-gemini"), env: {} }),
    ]);
    await registry.probeAll(runtime, env);

    pipeline = new TaskExecutionPipeline(runtime, registry, {
      env,
      verificationRunner: async () => ({
        total: 3,
        passed: 3,
        failed: 0,
        skipped: 0,
        durationMs: 25,
        raw: "3/3 tests passed",
      }),
    });

    const mcpServer = createRelayMcpServer({
      runtime,
      registry,
      pipeline,
      maxOutputBytes: 4_096,
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "vitest-mcp-client", version: "0.1.0" });
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);
    serverClose = async () => {
      await client.close();
      await mcpServer.close();
    };
  });

  afterEach(async () => {
    await serverClose();
    runtime.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("registers all 9 exact canonical MCP tools from MCP_TOOL_REGISTRY", async () => {
    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([...MCP_TOOL_NAMES].sort());
  });

  it("runs full MCP task lifecycle: submit -> execute -> status -> report -> diff -> tests -> correction -> history", async () => {
    // 1. list_authorized_projects
    const projectsRes = await client.callTool({ name: "list_authorized_projects", arguments: {} });
    expect(projectsRes.isError).toBeFalsy();
    const projectsJson = parseToolJson(projectsRes);
    expect((projectsJson.projects as Array<{ id: string }>).map((p) => p.id)).toEqual([projectId]);

    // 2. list_available_agents
    const agentsRes = await client.callTool({ name: "list_available_agents", arguments: {} });
    const agentsJson = parseToolJson(agentsRes);
    const agents = agentsJson.agents as Array<{ slug: string; status: string }>;
    expect(agents.find((a) => a.slug === "claude-code")?.status).toBe("probed");
    expect(agents.find((a) => a.slug === "codex")?.status).toBe("not_installed");
    expect(agents.find((a) => a.slug === "gemini-cli")?.status).toBe("not_installed");

    // 3. submit_task
    const submitRes = await client.callTool({
      name: "submit_task",
      arguments: {
        projectId,
        agentId: "agent_claude-code",
        chatConnectionId: connectionId,
        mode: "task_completion",
        title: "Update app.txt",
        description: "Append world",
        workingDir: projectDir,
        acceptanceCriteria: [
          { id: "c1", kind: "exit_code_zero", description: "Exit 0" },
          { id: "c2", kind: "diff_nonempty", description: "Must modify file" },
          { id: "c3", kind: "tests_pass", description: "Tests must pass" },
        ],
        riskLevel: "write",
      },
    });
    expect(submitRes.isError).toBeFalsy();
    const submitJson = parseToolJson(submitRes);
    const taskId = submitJson.taskId as string;
    expect(submitJson.requiresApproval).toBe(false);

    // Execute via pipeline
    const execRes = await pipeline.executeTask(taskId as `task_${string}`, {
      actor: "mcp_client",
    });
    expect(execRes.allSatisfied).toBe(true);

    // 4. get_task_status
    const statusRes = await client.callTool({ name: "get_task_status", arguments: { taskId } });
    const statusJson = parseToolJson(statusRes);
    expect(statusJson.status).toBe("completed");

    // 5. get_agent_report (must be redacted!)
    const reportRes = await client.callTool({ name: "get_agent_report", arguments: { taskId } });
    const reportJson = parseToolJson(reportRes);
    expect(String(reportJson.stdoutSanitized)).not.toContain("MCPSECRETVALUE");
    expect(String(reportJson.stdoutSanitized)).toContain("[REDACTED]");
    expect(reportJson.filesChanged).toContain("app.txt");

    // 6. get_code_diff
    const diffRes = await client.callTool({ name: "get_code_diff", arguments: { taskId } });
    const diffJson = parseToolJson(diffRes);
    expect(diffJson.hasDiff).toBe(true);
    expect((diffJson.diff as { unified: string }).unified).toContain("+world");

    // 7. get_test_results
    const testsRes = await client.callTool({ name: "get_test_results", arguments: { taskId } });
    const testsJson = parseToolJson(testsRes);
    expect(testsJson.hasTestResults).toBe(true);
    expect((testsJson.testResults as { passed: number }).passed).toBe(3);

    // 8. request_correction
    const corrRes = await client.callTool({
      name: "request_correction",
      arguments: {
        baseTaskId: taskId,
        title: "Polish app.txt",
        description: "Add trailing line",
        acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      },
    });
    expect(corrRes.isError).toBeFalsy();
    const corrJson = parseToolJson(corrRes);
    expect(corrJson.baseTaskId).toBe(taskId);
    expect(corrJson.taskId).not.toBe(taskId);

    // 9. get_task_history with limit & cursor
    const hist1 = parseToolJson(
      await client.callTool({ name: "get_task_history", arguments: { projectId, limit: 1 } }),
    );
    expect((hist1.tasks as Array<{ taskId: string }>).map((t) => t.taskId)).toEqual([taskId]);

    const hist2 = parseToolJson(
      await client.callTool({
        name: "get_task_history",
        arguments: { projectId, limit: 5, cursor: taskId },
      }),
    );
    expect((hist2.tasks as Array<{ taskId: string }>).map((t) => t.taskId)).toEqual([
      corrJson.taskId,
    ]);
  });

  it("rejects unauthorized projects, high-risk unapproved tasks pause, and errors are safe", async () => {
    // Unauthorized projectId
    const unauth = await client.callTool({
      name: "submit_task",
      arguments: {
        projectId: "project_unknown-999",
        mode: "task_completion",
        title: "Bad project",
        workingDir: projectDir,
        acceptanceCriteria: [],
        riskLevel: "read",
      },
    });
    expect(unauth.isError).toBe(true);
    expect((parseToolJson(unauth).error as { code: string }).code).toBe("unauthorized_project");

    // Path outside authorized directory
    const escapeRes = await client.callTool({
      name: "submit_task",
      arguments: {
        projectId,
        agentId: "agent_claude-code",
        chatConnectionId: connectionId,
        mode: "task_completion",
        title: "Escape path",
        workingDir: tempRoot,
        acceptanceCriteria: [],
        riskLevel: "read",
      },
    });
    expect(escapeRes.isError).toBe(true);
    expect((parseToolJson(escapeRes).error as { code: string }).code).toBe("unauthorized_project");

    // Missing task returns safe not_found
    const missing = await client.callTool({
      name: "get_task_status",
      arguments: { taskId: "task_missing-000" },
    });
    expect(missing.isError).toBe(true);
    expect((parseToolJson(missing).error as { code: string }).code).toBe("not_found");

    // High-risk task enters awaiting_approval
    const risky = await client.callTool({
      name: "submit_task",
      arguments: {
        projectId,
        agentId: "agent_claude-code",
        chatConnectionId: connectionId,
        mode: "task_completion",
        title: "Risky push",
        workingDir: projectDir,
        acceptanceCriteria: [],
        riskLevel: "push",
      },
    });
    const riskyJson = parseToolJson(risky);
    expect(riskyJson.requiresApproval).toBe(true);
    expect(riskyJson.status).toBe("awaiting_approval");

    // Ensure audit entries exist with actor=mcp_client
    const audits = runtime.auditLog
      .list({ limit: 50 })
      .filter((entry) => entry.actor === "mcp_client");
    expect(audits.length).toBeGreaterThanOrEqual(4);
  });

  it("enforces loopback-only binding, Bearer auth, and Origin checks on optional HTTP transport", async () => {
    await expect(
      startLoopbackHttpServer({
        createServer: () => createRelayMcpServer({ runtime, registry, pipeline }),
        host: "127.0.0.1",
        port: 0,
        httpsCertPath: "missing-cert.pem",
      }),
    ).rejects.toThrow(/Both RELAY_HTTPS_CERT_PATH and RELAY_HTTPS_KEY_PATH/);

    await expect(
      startLoopbackHttpServer({
        createServer: () => createRelayMcpServer({ runtime, registry, pipeline }),
        host: "127.0.0.1",
        port: 0,
        httpsCertPath: "missing-cert.pem",
        httpsKeyPath: "missing-key.pem",
      }),
    ).rejects.toThrow(/Unable to read the Relay HTTPS certificate or key/);

    await expect(
      startLoopbackHttpServer({
        createServer: () => createRelayMcpServer({ runtime, registry, pipeline }),
        host: "0.0.0.0",
        port: 0,
      }),
    ).rejects.toThrow(/non-loopback/i);

    const handle = await startLoopbackHttpServer({
      createServer: () => createRelayMcpServer({ runtime, registry, pipeline }),
      host: "127.0.0.1",
      port: 0,
      authToken: "local-test-token-xyz",
    });

    try {
      const noAuth = await fetch(`http://127.0.0.1:${handle.port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(noAuth.status).toBe(401);

      const badOrigin = await fetch(`http://127.0.0.1:${handle.port}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer local-test-token-xyz",
          origin: "https://evil.example.com",
        },
        body: JSON.stringify({}),
      });
      expect(badOrigin.status).toBe(403);
    } finally {
      await handle.close();
    }
  });
});
