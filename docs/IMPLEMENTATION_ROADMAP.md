# AUTONOMOUS-PROJECT-RELAY — Implementation Roadmap

> Status: DRAFT (v0.1.0) · Scope: Prompt 01
> Ordered, dependency-aware plan. Phases are sequential unless noted. Each phase ends at a
> demonstrable, verifiable milestone. No phase depends on unverified external capabilities.

## Phase overview

| Phase | Name | Outcome | Effort (ideal) |
|---|---|---|---|
| 0 | Monorepo + Contracts | Shared typed contracts + build tooling compile and type-check | S |
| 1 | Local Runtime Core | Engine, authz, supervisor, persistence run headless and pass unit tests | M |
| 2 | Coding Agent Adapters | claude-code + codex + gemini adapters probe and run a real hello-world task in a scratch dir | M |
| 3 | MCP Server | Tools registered; a real MCP client can submit + poll a task end-to-end | M |
| 4 | Desktop App | Electron shell; project authz, task monitor, history, settings | L |
| 5 | Web Dashboard | Browser surface served by runtime; read-only reports, logs, config | M |
| 6 | Notifications | Windows visual + sound + Telegram, independently toggled | S |
| 7 | Continuity + Recovery | Resume on restart, retries, escalation, orphan cleanup hardened | M |
| 8 | Security Hardening | Prompt-injection guard, credential store, remote-auth/TLS, audit review | M |
| 9 | Packaging | Windows Installer (.exe, NSIS) + signing + CI | M |
| 10 | Validation & Release | End-to-end acceptance test matrix; release checklist | M |

S = Small (1–3 days) · M = Medium (3–8 days) · L = Large (1–3 weeks). These are planning
estimates for a single competent engineer, not commitments.

## Phase 0 — Monorepo + Contracts

**Goal:** a workspace that type-checks and builds an empty shell.

- [x] Initialize `package.json` (private), `tsconfig.base.json`, toolchain (npm workspaces + TypeScript strict,
      Vitest, ESLint, Prettier).
- [x] Create `packages/contracts` with shared types: `Task`, `TaskStatus`, `Project`, `Agent`,
      `Evidence`, `Report`, `Workflow`, event names, MCP tool schemas, JSON Schemas.
- [ ] Add `docs/CONTRIBUTING.md`, root `CLAUDE.md` (project guidance), `.editorconfig`.
- [x] Verify: `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check` all green.

**Exit criteria:** `contracts` compiles, exports no runtime deps, schema validation tests pass.

## Phase 1 — Local Runtime Core

**Goal:** headless runtime with no UI that can authorize a project, enqueue a task, and persist state.

- [x] SQLite schema + migrations (WAL via Node 22 built-in `node:sqlite`, 10 tables, FK enforcement, integrity checks).
- [x] Persistence repositories: projects, authorizations, tasks, workflows, workflow_steps, execution_events, task_evidence, agent_execution_sessions, approval_requests, audit_events.
- [x] Project Authorization service: canonical realpath allowlist, `path.relative` containment, consent-gated add, deny-by-default, symlink escape rejection.
- [x] Command Execution Policy: allowlist templates, shell wrapper refusal, metacharacter/`..`/`--`/scope checks, env filtering, risk approval gating.
- [x] Process Supervisor: direct `spawn` (`shell: false`), timeout, graceful termination, duplicate prevention, capped/sanitized stdout/stderr capture, session persistence.
- [x] Task Orchestration Engine: authoritative state machine, dependency DAG checks, evidence-gated acceptance, bounded retry + escalation, workflow tracking.
- [ ] External evidence collectors: live git diff collector and test-runner output parser (Phase 2).
- [ ] Internal loopback HTTP API with bearer token (deferred until Desktop/MCP integration in Phases 3–4).
- [x] Unit & integration tests for all Phase 1 subsystems (12/12 passing in `@relay/local-runtime`, 30/30 workspace total).

**Exit criteria:** verified on Linux (Node 22.24.0) with harmless fixture scripts and simulated restarts; Windows-specific junction and process-tree tests remain to be executed on Windows 10/11.

## Phase 2 — Coding Agent Adapters

**Goal:** real adapters can actually run an agent and return evidence.

- [ ] `CodingAgentAdapter` interface + capability probe contract.
- [ ] `claude-code` adapter (primary): discover binary, probe version, non-interactive exec in target dir,
      session resume for corrections.
- [ ] `codex` and `gemini-cli` adapters (probe + exec; capability negotiation per adapter).
- [ ] Adapter registry + discovery (PATH + user-configured paths).
- [ ] Integration test: run each *available* adapter against a scratch project in a temp dir and assert
      evidence (diff/log/test) is collected. Agents that are not installed are skipped, not failed.

**Exit criteria:** at least the installed adapter(s) complete a real task against a temp directory and
produce a verified unified diff + log. Unsuitable/unavailable agents are reported `unsupported`, never faked.

## Phase 3 — MCP Server

**Goal:** a standard MCP client drives RELAY end-to-end.

- [ ] Official MCP SDK server (`@modelcontextprotocol/sdk`), stdio transport; optional HTTP/SSE later.
- [ ] Register the 9 tools from `ARCHITECTURE.md` §5.C with JSON-Schema-validated inputs.
- [ ] Authorization: project allowlist + approval flags enforced in the server before forwarding.
- [ ] Tool integration tests (in-process client) + a live stdio smoke test with a real MCP client.

**Exit criteria:** an MCP client submits a task, polls status to completion, retrieves report + diff +
test results, and submits a correction that binds to the prior task.

## Phase 4 — Desktop App (Electron)

**Goal:** operator console.

- [ ] Electron main process: spawn/attach runtime, single-instance, tray, notifications, native dialogs.
- [ ] React renderer (Vite): project manager, agent connection manager, task monitor, history, settings.
- [ ] Sound control (ON/OFF + volume) independent of visual + Telegram.
- [ ] IPC security: `contextIsolation`, preload bridge, strict channel allowlist.
- [ ] Manual test on Windows 10/11.

**Exit criteria:** user can authorize a project, dispatch a task, watch live logs/status, and mute sound
while visual notifications continue.

## Phase 5 — Web Dashboard

**Goal:** browser surface for reports and config.

- [ ] Vite React app served by runtime HTTP API.
- [ ] Views: project overview, task status, agent status, reports, logs/history, configuration.
- [ ] Read-only by default; writes only via explicit auth (token) + `settings` scope.
- [ ] Verify loopback binding; remote access is opt-in and gated by `TECHNICAL_DECISIONS.md` §8.

**Exit criteria:** dashboard loads from `127.0.0.1`, shows live task status and a report, and refuses
unauthenticated writes.

## Phase 6 — Notifications

**Goal:** all channels work independently.

- [ ] Windows visual (Electron `Notification` / `node-notifier`).
- [ ] Completion sound with volume.
- [ ] Telegram channel (Bot API, optional; token via credential store).
- [ ] Failure + stuck-task alerts on all enabled channels.
- [ ] Per-channel toggle tests: sound OFF must not affect visual or Telegram.

**Exit criteria:** each channel toggles independently; failure alert fires on a forced failure.

## Phase 7 — Continuity + Recovery

**Goal:** the backend is resilient.

- [ ] Resume in-flight tasks on restart (mark interrupted tasks, resume or fail-safe).
- [ ] Bounded retry with exponential backoff; escalation to `BLOCKED` with alert.
- [ ] Orphan-process cleanup and stale-lock recovery.
- [ ] Workflow state persistence checkpoints verified across simulated crashes.

**Exit criteria:** a task interrupted mid-run resumes or fails safely without corrupting state; a
repeatedly failing task escalates and alerts instead of retrying forever.

## Phase 8 — Security Hardening

**Goal:** close the high-risk paths.

- [ ] Prompt-injection guard: sanitize untrusted repo/agent output before it reaches any prompt;
      strip control chars, cap size, never inject raw output unsanitized.
- [ ] Credential store (Windows Credential Manager via `keytar`) for Telegram/API secrets; no plaintext.
- [ ] Remote dashboard auth (token + TLS) implemented behind explicit config; loopback remains default.
- [ ] Audit log completeness; command-execution policy fuzz tests; secret-scan in CI.
- [ ] External security review pass (per `SECURITY_MODEL.md`).

**Exit criteria:** a crafted malicious file in the project directory cannot inject into agent prompts;
no secret appears in DB, logs, or source.

## Phase 9 — Packaging

**Goal:** installable Windows build.

- [ ] Electron-builder + NSIS target (`.exe`), per-machine + per-user.
- [ ] Code signing (cert required for production; dev builds clearly flagged unsigned).
- [ ] Single binary runtime bundle; SQLite native module included for the target arch.
- [ ] CI build on `windows-latest`; artifact upload; install/uninstall smoke test.

**Exit criteria:** a signed installer installs and launches on a clean Windows 10/11 VM; uninstall removes
all user data only after explicit confirmation.

## Phase 10 — Validation & Release

**Goal:** verified, evidence-backed release.

- [ ] End-to-end acceptance test matrix (both execution modes, all 3 adapters where installed,
      correction loop, offline planner, restart recovery, failure escalation).
- [ ] Performance/load sanity (large logs, many tasks).
- [ ] Release checklist (`PRODUCT-LAUNCH-CHECKLIST.md` alignment) + changelog + versioning.
- [ ] Documentation completeness pass.

**Exit criteria:** acceptance matrix green on Windows 10/11; release notes complete; no open
blocking risk.

## Cross-cutting

- **Testing strategy:** unit (pure logic) + integration (real adapters against temp dirs) +
  end-to-end (MCP client → runtime → adapter) + manual Windows UI. See `ARCHITECTURE.md` §10 and
  `TECHNICAL_DECISIONS.md` §10. No fabricated results.
- **CI:** typecheck + lint + unit on push; integration + e2e on PR; Windows-only runner.
- **Versioning:** SemVer from Phase 1; changelog maintained per release.

## Next recommended implementation task (from Prompt 01)

**Phase 0, step 1–2:** initialize the npm + TypeScript workspace and create `packages/contracts`
with the shared type definitions and MCP tool schemas. This is the smallest unit that unblocks all
other work and has no external dependencies.

## Not in scope for Prompt 01

- No implementation of the application (this document is a plan only).
- No deployment, no GitHub push, no destructive changes.
