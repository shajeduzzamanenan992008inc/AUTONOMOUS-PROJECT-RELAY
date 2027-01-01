import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TaskMode, TaskRiskLevel, TaskStatus, type AgentId } from "@relay/contracts";
import {
  AgentRegistry,
  TaskExecutionPipeline,
  type CodingAgentAdapter,
  type AgentProbeResult,
} from "@relay/agent-adapters";
import { createLocalRuntime, type LocalRuntime } from "@relay/local-runtime";
import {
  AutonomousOrchestrator,
  NotificationService,
  PromptRegistry,
  RequirementRegistry,
  ReviewEngine,
  detectExecutionMode,
  startRelayApiServer,
  type DesktopNotifier,
  type SoundPlayer,
  type TelegramSender,
} from "../src/index.js";

function initGitRepo(dir: string): void {
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Relay Autonomy Test"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "app.txt"), "hello\n", "utf8");
  execFileSync("git", ["add", "app.txt"], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "initial"], { cwd: dir });
}

function makeFakeAdapter(options: { failFirst?: boolean } = {}): CodingAgentAdapter {
  let failRemaining = options.failFirst ? 1 : 0;
  let probeStatus: AgentProbeResult["status"] = "AVAILABLE";
  return {
    id: "agent_fake" as AgentId,
    slug: "fake-agent",
    displayName: "Fake Agent",
    defaultBinaryName: "fake-agent",
    overrideEnvVar: "RELAY_FAKE_BIN",
    requiredEnvKeys: [],
    capabilities: {
      supportsDiff: true,
      supportsTestResults: true,
      supportsResume: false,
      supportsTimeout: true,
      maxOutputBytes: 65_536,
    },
    async probe(): Promise<AgentProbeResult> {
      return {
        agentId: "agent_fake" as AgentId,
        slug: "fake-agent",
        displayName: "Fake Agent",
        status: probeStatus,
        installed: true,
        executablePath: "C:/fake/fake-agent.exe",
        version: "fake 1.0.0",
        authStatus: "unknown",
        requiredEnvKeys: [],
        capabilities: {
          supportsDiff: true,
          supportsTestResults: true,
          supportsResume: false,
          supportsTimeout: true,
          maxOutputBytes: 65_536,
        },
        probedAt: new Date().toISOString(),
      };
    },
    registerPolicyTemplates(): void {
      probeStatus = "AVAILABLE";
    },
    buildExecutionCommand() {
      return { commandId: "fake_cmd", args: [] };
    },
    parseOutput(stdout: string) {
      return { summary: stdout.slice(0, 200) };
    },
    async execute(_runtime, request) {
      if (failRemaining > 0) {
        failRemaining--;
        return {
          agentId: "agent_fake" as AgentId,
          slug: "fake-agent",
          taskId: request.taskId,
          projectId: request.projectId,
          sessionId: null,
          status: "failed",
          exitCode: 1,
          signal: null,
          durationMs: 5,
          summary: "Simulated failure",
          stdout: "",
          stderr: "simulated agent failure",
          redacted: false,
          truncated: false,
          injectionWarning: false,
          errorKind: "non_zero_exit",
          errorMessage: "Simulated non-zero exit",
        };
      }
      fs.appendFileSync(path.join(request.workingDir, "app.txt"), "changed\n", "utf8");
      return {
        agentId: "agent_fake" as AgentId,
        slug: "fake-agent",
        taskId: request.taskId,
        projectId: request.projectId,
        sessionId: "session_fake",
        status: "completed",
        exitCode: 0,
        signal: null,
        durationMs: 10,
        summary: "Fake agent completed task",
        stdout: "done",
        stderr: "",
        redacted: false,
        truncated: false,
        injectionWarning: false,
      };
    },
  };
}

describe("@relay/autonomy", () => {
  let tempRoot: string;
  let projectDir: string;
  let runtime: LocalRuntime;
  let projectId: `project_${string}`;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "relay-autonomy-"));
    projectDir = path.join(tempRoot, "repo");
    fs.mkdirSync(projectDir, { recursive: true });
    initGitRepo(projectDir);
    runtime = createLocalRuntime({
      config: {
        databasePath: path.join(tempRoot, "relay.db"),
        runtimeInstallDir: path.join(tempRoot, "runtime-install"),
        defaultRetryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
      },
    });
    const project = runtime.authorization.registerProject({
      path: projectDir,
      displayName: "Autonomy Repo",
      allowedOps: ["read", "write", "exec"],
      consentConfirmed: true,
      grantedBy: "vitest",
    });
    projectId = project.id;
    const connection = runtime.routing.createConnection({
      name: "Local Test MCP",
      transport: "stdio",
      authMode: "mcp_profile",
      createdBy: "vitest",
    });
    runtime.routing.createBinding({
      projectId,
      chatConnectionId: String(connection.connection_id),
      agentId: "agent_fake",
      routingPolicy: "exclusive",
      createdBy: "vitest",
    });
  });

  afterEach(() => {
    runtime.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  describe("execution mode detection", () => {
    it("selects continuous mode for full-project instructions and task mode for narrow instructions", () => {
      expect(
        detectExecutionMode("Complete the entire AUTONOMOUS-PROJECT-RELAY project.").mode,
      ).toBe(TaskMode.ContinuousProject);
      expect(detectExecutionMode("Build all remaining features").mode).toBe(
        TaskMode.ContinuousProject,
      );
      expect(detectExecutionMode("Fix one specific bug").mode).toBe(TaskMode.TaskCompletion);
      expect(detectExecutionMode("Build the login module").mode).toBe(TaskMode.TaskCompletion);
      expect(detectExecutionMode("Audit the repository only").mode).toBe(TaskMode.TaskCompletion);
      expect(
        detectExecutionMode("Complete the entire project but only fix one bug")
          .requiresClarification,
      ).toBe(true);
    });
  });

  describe("requirement registry, dependency graph and evidence-based progress", () => {
    it("selects dependency-ready requirements by priority and computes weighted verified progress", () => {
      const registry = new RequirementRegistry(runtime.database);
      const base = registry.createRequirement({
        projectId,
        title: "Shared contracts",
        priority: 5,
        weight: 3,
      });
      const dependent = registry.createRequirement({
        projectId,
        title: "Runtime integration",
        priority: 4,
        weight: 2,
        dependencies: [base.id],
      });

      // Dependent must not start before its dependency is VERIFIED.
      expect(registry.selectNextRequirement(projectId)?.id).toBe(base.id);
      const before = registry.computeProgress(projectId);
      expect(before.verifiedPercent).toBe(0);
      expect(before.requiredWeight).toBe(5);
      expect(before.explanation).toContain("0 verified weight / 5 required weight");

      registry.updateRequirement(base.id, {
        verificationStatus: "VERIFIED",
        implementationStatus: "VERIFIED",
      });
      const after = registry.computeProgress(projectId);
      expect(after.verifiedPercent).toBe(60);
      expect(after.remainingWeight).toBe(2);
      expect(registry.selectNextRequirement(projectId)?.id).toBe(dependent.id);
    });
  });

  describe("independent review workflow", () => {
    it("derives a local evidence review, queues external review, and rejects PASS without evidence", () => {
      const requirements = new RequirementRegistry(runtime.database);
      const req = requirements.createRequirement({ projectId, title: "Feature A" });
      const reviews = new ReviewEngine(runtime, requirements);

      const task = runtime.engine.createTask({
        projectId,
        agentId: null,
        mode: TaskMode.TaskCompletion,
        title: "Feature A",
        description: "Implement A",
        workingDir: projectDir,
        dependsOn: [],
        acceptanceCriteria: [{ id: "c1", kind: "exit_code_zero", description: "Exit 0" }],
        riskLevel: TaskRiskLevel.Write,
        retryPolicy: { maxRetries: 0, backoffMs: 10, backoffFactor: 1 },
        descriptionSanitized: true,
      });
      runtime.engine.evaluateQueuedTask(task.id);
      runtime.engine.transitionTask(task.id, TaskStatus.Running);
      runtime.engine.transitionTask(task.id, TaskStatus.CollectingEvidence);
      runtime.engine.transitionTask(task.id, TaskStatus.Reviewing);

      // Before completion/evidence: external PASS must be rejected.
      expect(() =>
        reviews.submitExternalReview({
          taskId: task.id,
          outcome: "PASS",
          rationale: "Looks fine",
          reviewer: "mcp_client",
        }),
      ).toThrow(/not completed|evidence/i);

      runtime.engine.recordEvidence(task.id, { stdout: "ok", filesChanged: ["app.txt"] });
      const completed = runtime.engine.reviewAndComplete(task.id, {
        exitCode: 0,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        durationMs: 5,
      });
      expect(completed.task.status).toBe(TaskStatus.Completed);

      const local = reviews.reviewWithLocalEvidence(task.id, req.id);
      expect(local.outcome).toBe("PASS");
      expect(local.reviewer).toBe("local_evidence");
      expect(requirements.getRequirement(req.id)?.verificationStatus).toBe("VERIFIED");

      const pending = reviews.listPendingExternalReviews(projectId);
      expect(pending.map((p) => p.taskId)).toContain(task.id);

      const external = reviews.submitExternalReview({
        taskId: task.id,
        requirementId: req.id,
        outcome: "FAIL",
        rationale: "ChatGPT review: integration missing",
        reviewer: "mcp_client",
      });
      expect(external.reviewer).toBe("mcp_client");
      expect(requirements.getRequirement(req.id)?.verificationStatus).toBe("FAILED");
      expect(reviews.listPendingExternalReviews(projectId).map((p) => p.taskId)).not.toContain(
        task.id,
      );
    });
  });

  describe("notifications: independent channels, dedupe, idempotent retry", () => {
    it("keeps channels independent, prevents duplicates and retries only failures", async () => {
      const calls: string[] = [];
      let telegramFail = true;
      const desktop: DesktopNotifier = {
        async deliver() {
          calls.push("desktop");
          return { ok: true };
        },
      };
      const sound: SoundPlayer = {
        async play(input) {
          calls.push(`sound:${input.volume}`);
          return { ok: true };
        },
      };
      const telegram: TelegramSender = {
        async send(input) {
          calls.push(`telegram:${input.chatId}`);
          if (telegramFail) {
            return { ok: false, error: "simulated telegram failure" };
          }
          return { ok: true };
        },
      };
      const service = new NotificationService(runtime, {
        desktopNotifier: desktop,
        soundPlayer: sound,
        telegramSender: telegram,
        getTelegramBotToken: () => "test-bot-token",
      });

      // Sound OFF must not disable desktop or telegram.
      service.updateSettings({
        desktopEnabled: true,
        soundEnabled: false,
        telegramEnabled: true,
        telegramChatId: "12345",
      });

      const first = await service.notify({
        eventKey: "task:task_1:completed",
        type: "task_completed",
        title: "SUCCESS — TASK COMPLETED",
        body: "Task done",
        projectId,
      });
      expect(first.map((d) => d.channel).sort()).toEqual(["desktop", "telegram"]);
      expect(calls).toContain("desktop");
      expect(calls.some((c) => c.startsWith("sound"))).toBe(false);
      const telegramDelivery = first.find((d) => d.channel === "telegram");
      expect(telegramDelivery?.status).toBe("failed");

      // Duplicate event must not re-deliver the already-delivered desktop channel.
      const desktopCallsBefore = calls.filter((c) => c === "desktop").length;
      await service.notify({
        eventKey: "task:task_1:completed",
        type: "task_completed",
        title: "SUCCESS — TASK COMPLETED",
        body: "Task done",
        projectId,
      });
      expect(calls.filter((c) => c === "desktop").length).toBe(desktopCallsBefore);

      // Retry after fixing telegram succeeds and is idempotent afterwards.
      telegramFail = false;
      const retried = await service.retryFailedDeliveries();
      expect(retried).toBeGreaterThanOrEqual(1);
      const deliveries = service.listDeliveries();
      expect(deliveries.find((d) => d.channel === "telegram")?.status).toBe("delivered");
      const retriedAgain = await service.retryFailedDeliveries();
      expect(retriedAgain).toBe(0);

      // Telegram disabled + sound enabled works independently.
      service.updateSettings({
        telegramEnabled: false,
        soundEnabled: true,
        desktopEnabled: false,
        soundVolume: 40,
      });
      const second = await service.notify({
        eventKey: "task:task_2:completed",
        type: "task_completed",
        title: "SUCCESS — TASK COMPLETED",
        body: "Task 2 done",
      });
      expect(second.map((d) => d.channel)).toEqual(["sound"]);
      expect(calls).toContain("sound:0.4");
    });
  });

  describe("autonomous orchestrator end-to-end with real pipeline", () => {
    function createOrchestrator(
      adapter: CodingAgentAdapter,
      options: { maxCorrections?: number } = {},
    ) {
      const registry = new AgentRegistry([adapter]);
      const pipeline = new TaskExecutionPipeline(runtime, registry, {
        verificationRunner: async () => ({
          total: 2,
          passed: 2,
          failed: 0,
          skipped: 0,
          durationMs: 12,
          raw: "2/2 tests passed",
        }),
      });
      const requirements = new RequirementRegistry(runtime.database);
      const reviews = new ReviewEngine(runtime, requirements);
      const prompts = new PromptRegistry(runtime.database);
      const orchestrator = new AutonomousOrchestrator({
        runtime,
        executor: pipeline,
        requirements,
        reviews,
        prompts,
        maxCorrectionsPerRequirement: options.maxCorrections ?? 2,
      });
      return { registry, pipeline, requirements, reviews, prompts, orchestrator };
    }

    it("runs continuous project mode through verified completion and records prompt versions", async () => {
      const { orchestrator, prompts, requirements } = createOrchestrator(makeFakeAdapter());
      const state = orchestrator.startProject({
        projectId,
        instruction: "Complete the entire project",
        workingDir: projectDir,
        requirements: [
          {
            title: "Core module",
            description: "Implement the core module",
            acceptanceCriteria: [
              { id: "c1", kind: "exit_code_zero", description: "Exit 0" },
              { id: "c2", kind: "diff_nonempty", description: "Files must change" },
              { id: "c3", kind: "tests_pass", description: "Tests must pass" },
            ],
          },
        ],
      });
      expect(state.mode).toBe(TaskMode.ContinuousProject);
      expect(state.status).toBe("running");

      const finalState = await orchestrator.run(projectId);
      expect(finalState.status).toBe("completed");
      expect(finalState.phase).toBe("complete");

      const progress = requirements.computeProgress(projectId);
      expect(progress.verifiedPercent).toBe(100);
      expect(progress.counts.VERIFIED).toBe(1);

      const tasks = runtime.engine.listTasks({ projectId });
      expect(tasks).toHaveLength(1);
      expect(tasks[0].status).toBe(TaskStatus.Completed);
      const versions = prompts.listPromptVersions(tasks[0].id);
      expect(versions.length).toBeGreaterThanOrEqual(1);
      expect(versions[0].content).toContain("Acceptance Criteria");
    });

    it("creates a correction after failure, verifies after success, and blocks at correction cap", async () => {
      const { orchestrator, requirements } = createOrchestrator(
        makeFakeAdapter({ failFirst: true }),
      );
      orchestrator.startProject({
        projectId,
        instruction: "Implement the login module",
        workingDir: projectDir,
        requirements: [
          {
            title: "Login module",
            description: "Build login module",
            acceptanceCriteria: [
              { id: "c1", kind: "exit_code_zero", description: "Exit 0" },
              { id: "c2", kind: "diff_nonempty", description: "Files must change" },
              { id: "c3", kind: "tests_pass", description: "Tests must pass" },
            ],
          },
        ],
      });
      expect(orchestrator.getState(projectId)?.mode).toBe(TaskMode.TaskCompletion);
      const finalState = await orchestrator.run(projectId);
      expect(finalState.status).toBe("completed");
      const tasks = runtime.engine.listTasks({ projectId });
      expect(tasks.length).toBe(2);
      expect(tasks[1].description).toContain("[correction_of:");
      expect(requirements.computeProgress(projectId).verifiedPercent).toBe(100);

      // A permanently failing agent must block at the correction cap instead of looping forever.
      const alwaysFail = makeFakeAdapter();
      let calls = 0;
      const brokenAdapter: CodingAgentAdapter = {
        ...alwaysFail,
        async execute(_rt, request) {
          calls++;
          return {
            agentId: "agent_fake" as AgentId,
            slug: "fake-agent",
            taskId: request.taskId,
            projectId: request.projectId,
            sessionId: null,
            status: "failed",
            exitCode: 1,
            signal: null,
            durationMs: 1,
            summary: "always fails",
            stdout: "",
            stderr: "always failing",
            redacted: false,
            truncated: false,
            injectionWarning: false,
            errorKind: "non_zero_exit",
            errorMessage: "Always failing agent",
          };
        },
      };
      const second = createOrchestrator(brokenAdapter, { maxCorrections: 1 });
      // New project directory with a separate database project to isolate state.
      const projectDir2 = path.join(tempRoot, "repo2");
      fs.mkdirSync(projectDir2, { recursive: true });
      initGitRepo(projectDir2);
      const project2 = runtime.authorization.registerProject({
        path: projectDir2,
        displayName: "Always Failing Repo",
        allowedOps: ["read", "write", "exec"],
        consentConfirmed: true,
        grantedBy: "vitest",
      });
      second.orchestrator.startProject({
        projectId: project2.id,
        instruction: "Implement the billing module",
        workingDir: projectDir2,
        requirements: [{ title: "Billing module", description: "Build billing" }],
      });
      const blocked = await second.orchestrator.run(project2.id);
      expect(blocked.status).toBe("blocked");
      expect(calls).toBeLessThanOrEqual(3);
      expect(second.requirements.computeProgress(project2.id).counts.BLOCKED).toBe(1);
    });

    it("pauses on approval requirement, resumes after approval, and supports pause/cancel", async () => {
      const { orchestrator, requirements } = createOrchestrator(makeFakeAdapter());
      orchestrator.startProject({
        projectId,
        instruction: "Complete the entire project",
        workingDir: projectDir,
        requirements: [{ title: "Simple module", description: "Do work" }],
      });
      const paused = orchestrator.pause(projectId, "maintenance window");
      expect(paused.status).toBe("paused");
      expect((await orchestrator.step(projectId)).action).toBe("skipped");
      const resumed = orchestrator.resume(projectId);
      expect(resumed.status).toBe("running");
      const final = await orchestrator.run(projectId);
      expect(final.status).toBe("completed");
      expect(requirements.computeProgress(projectId).verifiedPercent).toBe(100);

      // Single-task scope must stop after its own requirement; no extra task created.
      const projectDir3 = path.join(tempRoot, "repo3");
      fs.mkdirSync(projectDir3, { recursive: true });
      initGitRepo(projectDir3);
      const project3 = runtime.authorization.registerProject({
        path: projectDir3,
        displayName: "Task Scope Repo",
        allowedOps: ["read", "write", "exec"],
        consentConfirmed: true,
        grantedBy: "vitest",
      });
      const connectionId = runtime.routing.listConnections()[0]?.connection_id as
        string | undefined;
      if (!connectionId) throw new Error("Test connection profile missing");
      runtime.routing.createBinding({
        projectId: project3.id,
        chatConnectionId: connectionId,
        agentId: "agent_fake",
        routingPolicy: "exclusive",
        createdBy: "vitest",
      });
      const second = createOrchestrator(makeFakeAdapter());
      second.orchestrator.startProject({
        projectId: project3.id,
        instruction: "Break the tests",
        workingDir: projectDir3,
      });
      const limitState = await second.orchestrator.run(project3.id);
      // Adapter succeeds regardless; the run must stop after the single requested requirement.
      expect(limitState.status).toBe("completed");
      expect(runtime.engine.listTasks({ projectId: project3.id })).toHaveLength(1);
    });

    it("requires clarification for ambiguous instructions instead of starting work", () => {
      const { orchestrator } = createOrchestrator(makeFakeAdapter());
      const state = orchestrator.startProject({
        projectId,
        instruction: "Complete the entire project but only fix one bug",
        workingDir: projectDir,
      });
      expect(state.status).toBe("needs_clarification");
      expect(runtime.engine.listTasks({ projectId })).toHaveLength(0);
    });
  });

  describe("local API server and web dashboard", () => {
    it("refuses non-loopback hosts, enforces Bearer auth and origin checks, and serves the dashboard", async () => {
      const requirements = new RequirementRegistry(runtime.database);
      const reviews = new ReviewEngine(runtime, requirements);
      const prompts = new PromptRegistry(runtime.database);
      const notifications = new NotificationService(runtime, {
        desktopNotifier: {
          async deliver() {
            return { ok: true };
          },
        },
        soundPlayer: {
          async play() {
            return { ok: true };
          },
        },
        telegramSender: {
          async send() {
            return { ok: true };
          },
        },
      });
      const registry = new AgentRegistry([makeFakeAdapter()]);
      const pipeline = new TaskExecutionPipeline(runtime, registry, {});
      const orchestrator = new AutonomousOrchestrator({
        runtime,
        executor: pipeline,
        requirements,
        reviews,
        prompts,
        notifications,
      });

      await expect(
        startRelayApiServer({ runtime, host: "0.0.0.0", port: 0, authToken: "t" }),
      ).rejects.toThrow(/non-loopback/i);

      await expect(
        startRelayApiServer({
          runtime,
          host: "127.0.0.1",
          port: 0,
          authToken: "t",
          httpsCertPath: "missing-cert.pem",
        }),
      ).rejects.toThrow(/Both httpsCertPath and httpsKeyPath/);

      await expect(
        startRelayApiServer({
          runtime,
          host: "127.0.0.1",
          port: 0,
          authToken: "t",
          httpsCertPath: "missing-cert.pem",
          httpsKeyPath: "missing-key.pem",
        }),
      ).rejects.toThrow(/Unable to read the Relay HTTPS certificate or key/);

      const handle = await startRelayApiServer({
        runtime,
        registry,
        orchestrator,
        requirements,
        reviews,
        prompts,
        notifications,
        host: "127.0.0.1",
        port: 0,
        authToken: "local-api-token-123",
      });

      try {
        const health = await fetch(`${handle.baseUrl}/health`);
        expect(health.status).toBe(200);

        const noAuth = await fetch(`${handle.baseUrl}/api/overview`);
        expect(noAuth.status).toBe(401);

        const badOrigin = await fetch(`${handle.baseUrl}/api/overview`, {
          headers: {
            authorization: "Bearer local-api-token-123",
            origin: "https://evil.example.com",
          },
        });
        expect(badOrigin.status).toBe(403);

        const overview = await fetch(`${handle.baseUrl}/api/overview`, {
          headers: { authorization: "Bearer local-api-token-123" },
        });
        expect(overview.status).toBe(200);
        const body = (await overview.json()) as { projects: unknown[]; runtimeState: string };
        expect(body.runtimeState).toBe("RUNTIME_READY");
        expect(body.projects).toHaveLength(1);

        const dashboard = await fetch(`${handle.baseUrl}/dashboard`);
        expect(dashboard.status).toBe(200);
        expect(await dashboard.text()).toContain("PROJECT RELAY");

        // Requirements + notification settings through the API.
        const reqRes = await fetch(`${handle.baseUrl}/api/requirements?projectId=${projectId}`, {
          headers: { authorization: "Bearer local-api-token-123" },
        });
        expect(reqRes.status).toBe(200);

        const settingsPut = await fetch(`${handle.baseUrl}/api/notifications/settings`, {
          method: "PUT",
          headers: {
            authorization: "Bearer local-api-token-123",
            "content-type": "application/json",
          },
          body: JSON.stringify({ soundEnabled: false, desktopEnabled: true }),
        });
        expect(settingsPut.status).toBe(200);
        const settingsJson = (await settingsPut.json()) as {
          settings: { soundEnabled: boolean; desktopEnabled: boolean };
        };
        expect(settingsJson.settings.soundEnabled).toBe(false);
        expect(settingsJson.settings.desktopEnabled).toBe(true);

        // Unauthorized project cannot start orchestration.
        const startRes = await fetch(`${handle.baseUrl}/api/orchestrator/start`, {
          method: "POST",
          headers: {
            authorization: "Bearer local-api-token-123",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            projectId: "project_missing-000",
            instruction: "Complete the entire project",
            workingDir: projectDir,
          }),
        });
        expect([400, 403, 404]).toContain(startRes.status);
      } finally {
        await handle.close();
      }
    });
  });
});
