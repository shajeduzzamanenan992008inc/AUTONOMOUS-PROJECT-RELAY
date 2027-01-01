import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TaskMode, TaskRiskLevel, TaskStatus } from "@relay/contracts";
import { createLocalRuntime, type LocalRuntime } from "@relay/local-runtime";
import {
  AgentRegistry,
  ClaudeCodeAdapter,
  CodexAdapter,
  GeminiCliAdapter,
  TaskExecutionPipeline,
  classifyAgentFailure,
  findExecutableOnPath,
} from "../src/index.js";

function writeExecutableScript(dir: string, name: string, jsBody: string): string {
  const filePath = path.join(dir, name);
  const content = `#!/usr/bin/env node\n${jsBody}\n`;
  fs.writeFileSync(filePath, content, { encoding: "utf8", mode: 0o755 });
  fs.chmodSync(filePath, 0o755);
  return fs.realpathSync(filePath);
}

function initTempGitRepo(dir: string): void {
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Relay Test"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "README.md"), "# Sample\n", "utf8");
  execFileSync("git", ["add", "README.md"], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "initial"], { cwd: dir });
}

describe("@relay/agent-adapters", () => {
  let tempRoot: string;
  let binDir: string;
  let projectDir: string;
  let runtime: LocalRuntime;
  let projectId: ReturnType<LocalRuntime["authorization"]["registerProject"]>["id"];

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "relay-adapters-test-"));
    binDir = path.join(tempRoot, "bin");
    projectDir = path.join(tempRoot, "project");
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(projectDir, { recursive: true });

    runtime = createLocalRuntime({
      config: {
        databasePath: path.join(tempRoot, "relay.db"),
        maxOutputBytes: 4_096,
        killGraceMs: 250,
      },
    });

    const project = runtime.authorization.registerProject({
      path: projectDir,
      displayName: "Test Project",
      allowedOps: ["read", "write", "exec"],
      consentConfirmed: true,
      grantedBy: "vitest",
    });
    projectId = project.id;
    const connection = runtime.routing.createConnection({
      name: "Adapter Test MCP",
      transport: "stdio",
      authMode: "mcp_profile",
      createdBy: "vitest",
    });
    runtime.routing.createBinding({
      projectId,
      chatConnectionId: String(connection.connection_id),
      agentId: "agent_claude-code",
      routingPolicy: "exclusive",
      createdBy: "vitest",
    });
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    runtime.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("discovers executables safely and rejects missing or relative override paths", () => {
    const fakeBin = writeExecutableScript(binDir, "tool-cli", "console.log('1.0.0');");
    const resolvedOverride = findExecutableOnPath("tool-cli", fakeBin);
    expect(resolvedOverride).not.toBeNull();
    expect(
      resolvedOverride && fs.readFileSync(resolvedOverride).equals(fs.readFileSync(fakeBin)),
    ).toBe(true);
    const resolvedFromPath = findExecutableOnPath("tool-cli", undefined, { PATH: binDir });
    expect(resolvedFromPath).not.toBeNull();
    expect(
      resolvedFromPath && fs.readFileSync(resolvedFromPath).equals(fs.readFileSync(fakeBin)),
    ).toBe(true);
    expect(findExecutableOnPath("missing-cli", undefined, { PATH: binDir })).toBeNull();
    expect(findExecutableOnPath("tool-cli", "./relative/tool-cli")).toBeNull();
    expect(findExecutableOnPath("tool-cli", path.join(binDir, "does-not-exist"))).toBeNull();
  });

  it("reports UNAVAILABLE, CONFIGURATION_REQUIRED, ERROR, and AVAILABLE honestly", async () => {
    const missingAdapter = new ClaudeCodeAdapter({
      executablePath: path.join(binDir, "nonexistent-claude"),
      env: {},
    });
    const missingProbe = await missingAdapter.probe();
    expect(missingProbe.status).toBe("UNAVAILABLE");
    expect(missingProbe.installed).toBe(false);

    const fakeClaude = writeExecutableScript(
      binDir,
      "claude",
      `if (process.argv.includes("--version")) { console.log("claude 1.2.3"); process.exit(0); }
       if (process.argv.includes("auth") && process.argv.includes("status")) { console.log(JSON.stringify({loggedIn:false})); process.exit(0); }`,
    );

    const unconfigured = new ClaudeCodeAdapter({ executablePath: fakeClaude, env: {} });
    const unconfiguredProbe = await unconfigured.probe();
    expect(unconfiguredProbe.status).toBe("CONFIGURATION_REQUIRED");
    expect(unconfiguredProbe.installed).toBe(true);
    expect(unconfiguredProbe.version).toBe("claude 1.2.3");
    expect(unconfiguredProbe.authStatus).toBe("cli_login_missing");

    const loggedInClaude = writeExecutableScript(
      binDir,
      "loggedin-claude",
      `if (process.argv.includes("--version")) { console.log("claude 1.2.3"); process.exit(0); }
       if (process.argv.includes("auth") && process.argv.includes("status")) { console.log(JSON.stringify({loggedIn:true})); process.exit(0); }`,
    );
    const loggedInAdapter = new ClaudeCodeAdapter({
      executablePath: loggedInClaude,
      env: {},
    });
    const loggedInProbe = await loggedInAdapter.probe();
    expect(loggedInProbe.status).toBe("AVAILABLE");
    expect(loggedInProbe.authStatus).toBe("cli_login_verified");

    const configured = new ClaudeCodeAdapter({
      executablePath: fakeClaude,
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-TEST_KEY_VALUE_1234567890" },
    });
    const configuredProbe = await configured.probe();
    expect(configuredProbe.status).toBe("AVAILABLE");
    expect(configuredProbe.authStatus).toBe("env_key_present_unverified");

    const brokenBin = writeExecutableScript(binDir, "broken-claude", "process.exit(2);");
    const brokenAdapter = new ClaudeCodeAdapter({
      executablePath: brokenBin,
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-TEST_KEY_VALUE_1234567890" },
    });
    const brokenProbe = await brokenAdapter.probe();
    expect(brokenProbe.status).toBe("ERROR");
    expect(brokenProbe.installed).toBe(true);

    const loggedInCodex = writeExecutableScript(
      binDir,
      "loggedin-codex",
      `if (process.argv.includes("--version")) { console.log("codex-cli 1.0.0"); process.exit(0); }
       if (process.argv.includes("login") && process.argv.includes("status")) { console.log("Logged in using ChatGPT"); process.exit(0); }`,
    );
    const codexAdapter = new CodexAdapter({
      executablePath: loggedInCodex,
      env: {},
    });
    const codexProbe = await codexAdapter.probe();
    expect(codexProbe.status).toBe("AVAILABLE");
    expect(codexProbe.authStatus).toBe("cli_login_verified");
  });

  it("executes all 3 CLI adapters via ProcessSupervisor and redacts leaked secrets", async () => {
    const claudeSecret = "sk-ant-api03-SUPERSECRETCLAUDE999999999";
    const codexSecret = "sk-proj-SUPERSECRETCODEX88888888888";
    const geminiSecret = "AIzaSySUPERSECRETGEMINI77777777777777";

    const fakeClaude = writeExecutableScript(
      binDir,
      "claude",
      `
      if (process.argv.includes("--version")) { console.log("claude 2.0.0"); process.exit(0); }
      const receivedKey = Boolean(process.env.ANTHROPIC_API_KEY);
      console.log(JSON.stringify({
        result: "Claude ok key=" + receivedKey + " leak=" + (process.env.ANTHROPIC_API_KEY || ""),
        session_id: "sess_claude_1"
      }));
      `,
    );
    const fakeCodex = writeExecutableScript(
      binDir,
      "codex",
      `
      if (process.argv.includes("--version")) { console.log("codex 0.50.0"); process.exit(0); }
      console.log(JSON.stringify({ type: "thread.started", thread_id: "thr_codex_1" }));
      console.log(JSON.stringify({ type: "item.completed", item: { text: "Codex sandbox=" + process.argv[process.argv.indexOf("--sandbox") + 1] } }));
      `,
    );
    const fakeGemini = writeExecutableScript(
      binDir,
      "gemini",
      `
      if (process.argv.includes("--version")) { console.log("gemini 0.9.0"); process.exit(0); }
      console.log(JSON.stringify({ response: "Gemini ok", session_id: "sess_gemini_1" }));
      `,
    );

    const adapters = [
      new ClaudeCodeAdapter({
        executablePath: fakeClaude,
        env: { ANTHROPIC_API_KEY: claudeSecret },
      }),
      new CodexAdapter({
        executablePath: fakeCodex,
        env: { OPENAI_API_KEY: codexSecret },
      }),
      new GeminiCliAdapter({
        executablePath: fakeGemini,
        env: { GEMINI_API_KEY: geminiSecret },
      }),
    ];

    const registry = new AgentRegistry(adapters);
    const probes = await registry.probeAll(runtime);
    expect(probes.every((p) => p.status === "AVAILABLE")).toBe(true);
    expect(runtime.events.list({ type: "agent.detected" })).toHaveLength(3);
    expect(runtime.events.list({ type: "agent.available" })).toHaveLength(3);

    for (const adapter of adapters) {
      const task = runtime.engine.createTask({
        projectId,
        agentId: adapter.id,
        mode: TaskMode.TaskCompletion,
        title: `Run ${adapter.slug}`,
        description: "Verify adapter invocation",
        workingDir: projectDir,
        dependsOn: [],
        acceptanceCriteria: [
          { id: "c1", kind: "exit_code_zero", description: "Must exit cleanly" },
        ],
        riskLevel: TaskRiskLevel.Read,
        retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
        descriptionSanitized: true,
      });
      runtime.engine.evaluateQueuedTask(task.id);

      const report = await adapter.execute(runtime, {
        taskId: task.id,
        projectId,
        workingDir: projectDir,
        prompt: "Inspect repo",
        riskLevel: TaskRiskLevel.Read,
      });

      expect(report.status).toBe("completed");
      expect(report.exitCode).toBe(0);
      expect(report.stdout).not.toContain(claudeSecret);
      expect(report.stdout).not.toContain(codexSecret);
      expect(report.stdout).not.toContain(geminiSecret);

      if (adapter.slug === "claude-code") {
        expect(report.structuredSessionId).toBe("sess_claude_1");
        expect(report.summary).toContain("key=true");
        expect(report.summary).toContain("[REDACTED]");
        expect(report.redacted).toBe(true);
      } else if (adapter.slug === "codex") {
        expect(report.structuredSessionId).toBe("thr_codex_1");
        expect(report.summary).toContain("sandbox=read-only");
      } else {
        expect(report.structuredSessionId).toBe("sess_gemini_1");
        expect(report.summary).toBe("Gemini ok");
      }
    }

    // Ensure secrets never entered audit_log or execution_events tables.
    const auditText = JSON.stringify(runtime.auditLog.list({ limit: 500 }));
    const eventsText = JSON.stringify(runtime.events.list({ limit: 500 }));
    expect(auditText).not.toContain(claudeSecret);
    expect(eventsText).not.toContain(claudeSecret);
  });

  it("classifies errors, enforces timeout, cancellation, and output truncation", async () => {
    expect(classifyAgentFailure("HTTP 429 rate limit exceeded", "", 1, "failed")).toBe(
      "rate_limited",
    );
    expect(classifyAgentFailure("insufficient_quota", "", 1, "failed")).toBe("quota_exceeded");
    expect(classifyAgentFailure("401 unauthorized invalid api key", "", 1, "failed")).toBe(
      "auth_required",
    );

    const slowBin = writeExecutableScript(
      binDir,
      "claude-slow",
      `
      if (process.argv.includes("--version")) { console.log("claude 1.0"); process.exit(0); }
      setTimeout(() => console.log("too late"), 10000);
      `,
    );
    const slowAdapter = new ClaudeCodeAdapter({
      executablePath: slowBin,
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-TESTKEY000000000000000" },
    });

    const timeoutTask = runtime.engine.createTask({
      projectId,
      agentId: slowAdapter.id,
      mode: TaskMode.TaskCompletion,
      title: "Timeout test",
      description: "Should time out",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      riskLevel: TaskRiskLevel.Read,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });
    runtime.engine.evaluateQueuedTask(timeoutTask.id);

    const timeoutReport = await slowAdapter.execute(runtime, {
      taskId: timeoutTask.id,
      projectId,
      workingDir: projectDir,
      prompt: "Sleep",
      riskLevel: TaskRiskLevel.Read,
      timeoutMs: 250,
    });
    expect(timeoutReport.status).toBe("timed_out");
    expect(timeoutReport.errorKind).toBe("timeout");

    // Cancellation test
    const cancelTask = runtime.engine.createTask({
      projectId,
      agentId: slowAdapter.id,
      mode: TaskMode.TaskCompletion,
      title: "Cancel test",
      description: "Should cancel",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      riskLevel: TaskRiskLevel.Read,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });
    runtime.engine.evaluateQueuedTask(cancelTask.id);
    const execPromise = slowAdapter.execute(runtime, {
      taskId: cancelTask.id,
      projectId,
      workingDir: projectDir,
      prompt: "Long run",
      riskLevel: TaskRiskLevel.Read,
      timeoutMs: 10_000,
    });
    // Wait until the child process is actually running (Node startup time differs
    // between POSIX and Windows), instead of relying on a fixed sleep.
    for (let i = 0; i < 100 && !runtime.supervisor.isTaskRunning(cancelTask.id); i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(runtime.supervisor.isTaskRunning(cancelTask.id)).toBe(true);
    const terminated = await runtime.supervisor.terminateTask(cancelTask.id);
    expect(terminated).toBe(true);
    const cancelReport = await execPromise;
    expect(cancelReport.status).toBe("cancelled");
    expect(cancelReport.errorKind).toBe("cancelled");

    // Output truncation test
    const noisyBin = writeExecutableScript(
      binDir,
      "claude-noisy",
      `
      if (process.argv.includes("--version")) { console.log("claude 1.0"); process.exit(0); }
      console.log("X".repeat(12000));
      `,
    );
    const noisyAdapter = new ClaudeCodeAdapter({
      executablePath: noisyBin,
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-TESTKEY000000000000000" },
    });
    const noisyTask = runtime.engine.createTask({
      projectId,
      agentId: noisyAdapter.id,
      mode: TaskMode.TaskCompletion,
      title: "Truncate test",
      description: "Large output",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      riskLevel: TaskRiskLevel.Read,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });
    runtime.engine.evaluateQueuedTask(noisyTask.id);
    const noisyReport = await noisyAdapter.execute(runtime, {
      taskId: noisyTask.id,
      projectId,
      workingDir: projectDir,
      prompt: "Spam",
      riskLevel: TaskRiskLevel.Read,
    });
    expect(noisyReport.status).toBe("completed");
    expect(noisyReport.truncated).toBe(true);
    expect(Buffer.byteLength(noisyReport.stdout, "utf8")).toBeLessThanOrEqual(4_096);
  });

  it("enforces duplicate execution guard in ProcessSupervisor", async () => {
    const slowBin = writeExecutableScript(
      binDir,
      "claude-dup",
      `
      if (process.argv.includes("--version")) { console.log("claude 1.0"); process.exit(0); }
      setTimeout(() => console.log("done"), 2500);
      `,
    );
    const adapter = new ClaudeCodeAdapter({
      executablePath: slowBin,
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-TESTKEY000000000000000" },
    });
    const task = runtime.engine.createTask({
      projectId,
      agentId: adapter.id,
      mode: TaskMode.TaskCompletion,
      title: "Duplicate guard",
      description: "Test concurrent dispatch block",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      riskLevel: TaskRiskLevel.Read,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });
    runtime.engine.evaluateQueuedTask(task.id);

    const first = adapter.execute(runtime, {
      taskId: task.id,
      projectId,
      workingDir: projectDir,
      prompt: "Run 1",
      riskLevel: TaskRiskLevel.Read,
    });
    await new Promise((r) => setTimeout(r, 500));
    const second = await adapter.execute(runtime, {
      taskId: task.id,
      projectId,
      workingDir: projectDir,
      prompt: "Run 2",
      riskLevel: TaskRiskLevel.Read,
    });
    expect(second.status).toBe("blocked");
    expect(second.errorKind).toBe("duplicate_execution");
    const firstResult = await first;
    expect(firstResult.status).toBe("completed");
  });

  it("runs TaskExecutionPipeline with real git diff, approval gating, and authoritative review gate", async () => {
    initTempGitRepo(projectDir);

    const editingClaude = writeExecutableScript(
      binDir,
      "claude",
      `
      if (process.argv.includes("--version")) { console.log("claude 3.0.0"); process.exit(0); }
      const fs = require("node:fs");
      const path = require("node:path");
      if (process.argv[3] && process.argv[3].includes("Modify README")) {
        fs.appendFileSync(path.join(process.cwd(), "README.md"), "Updated by agent\\n");
      }
      console.log(JSON.stringify({ result: "Applied edit", session_id: "sess_pipe_1" }));
      `,
    );

    const env = { ANTHROPIC_API_KEY: "sk-ant-api03-PIPELINE_SECRET_123456" };
    const registry = new AgentRegistry([
      new ClaudeCodeAdapter({ executablePath: editingClaude, env }),
    ]);
    await registry.probeAll(runtime, env);

    const pipeline = new TaskExecutionPipeline(runtime, registry, {
      env,
      verificationRunner: async () => ({
        total: 2,
        passed: 2,
        failed: 0,
        skipped: 0,
        durationMs: 12,
        raw: "2/2 passed",
      }),
    });

    // 1. Passing task with real git diff
    const passTask = runtime.engine.createTask({
      projectId,
      agentId: "agent_claude-code",
      mode: TaskMode.TaskCompletion,
      title: "Update README",
      description: "Modify README.md",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [
        { id: "c_exit", kind: "exit_code_zero", description: "Exit code must be 0" },
        { id: "c_diff", kind: "diff_nonempty", description: "Real git diff required" },
        { id: "c_tests", kind: "tests_pass", description: "Verification tests must pass" },
      ],
      riskLevel: TaskRiskLevel.Write,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });

    const passRes = await pipeline.executeTask(passTask.id);
    expect(passRes.dispatched).toBe(true);
    expect(passRes.allSatisfied).toBe(true);
    expect(passRes.task.status).toBe(TaskStatus.Completed);
    expect(passRes.evidence?.evidence.diff?.unified).toContain("+Updated by agent");
    expect(passRes.evidence?.evidence.filesChanged).toContain("README.md");

    // 2. Exit code 0 MUST NOT complete when acceptance criterion fails
    const failCritTask = runtime.engine.createTask({
      projectId,
      agentId: "agent_claude-code",
      mode: TaskMode.TaskCompletion,
      title: "No-op expecting missing file",
      description: "Do not create file",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [
        { id: "c_exit", kind: "exit_code_zero", description: "Exit 0" },
        {
          id: "c_file",
          kind: "file_exists",
          params: { path: "must-not-exist.txt" },
          description: "File must exist",
        },
      ],
      riskLevel: TaskRiskLevel.Read,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });

    const failCritRes = await pipeline.executeTask(failCritTask.id);
    expect(failCritRes.allSatisfied).toBe(false);
    expect(failCritRes.task.status).not.toBe(TaskStatus.Completed);
    expect(failCritRes.task.status).toBe(TaskStatus.Escalated);

    // 3. High-risk task pauses in awaiting_approval
    const riskyTask = runtime.engine.createTask({
      projectId,
      agentId: "agent_claude-code",
      mode: TaskMode.TaskCompletion,
      title: "Risky destructive task",
      description: "Requires approval",
      workingDir: projectDir,
      dependsOn: [],
      acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
      riskLevel: TaskRiskLevel.Destructive,
      retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      descriptionSanitized: true,
    });
    const riskyRes = await pipeline.executeTask(riskyTask.id);
    expect(riskyRes.dispatched).toBe(false);
    expect(riskyRes.requiresApproval).toBe(true);
    expect(riskyRes.task.status).toBe(TaskStatus.AwaitingApproval);

    // 4. Correction preserves original history
    const corr = pipeline.requestCorrection({
      baseTaskId: failCritTask.id,
      title: "Fix missing file",
      description: "Create the missing artifact",
    });
    expect(corr.id).not.toBe(failCritTask.id);
    expect(corr.description).toContain(`[correction_of:${failCritTask.id}]`);
    expect(runtime.engine.getTaskOrThrow(failCritTask.id).status).toBe(TaskStatus.Escalated);
    expect(
      runtime.events.list({ taskId: corr.id, type: "task.correction_requested" }),
    ).toHaveLength(1);
  });
});
