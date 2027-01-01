# AUTONOMOUS-PROJECT-RELAY — Project Plan Implementation Report

**Plan source:** `Plan/Project Plan.md`
**Date:** 2026-12-31
**Host verified on:** Windows (Node v26.13.0, pnpm 12.31.0)

This report lists what was implemented from the project plan, what was verified with real
commands, and what is still open. Nothing below is marked verified without evidence.

---

## 1. Implemented in this cycle

### 1.1 New package `@relay/autonomy` (`packages/autonomy`)

| Module | Plan area | What it does |
| --- | --- | --- |
| `src/execution-mode.ts` | §5.3 Automatic mode detection | Detects Continuous Project Mode vs Task Completion Mode from the instruction. Ambiguous instructions return `requiresClarification=true` and start no work. |
| `src/requirements.ts` | §6 Project Completion Intelligence Engine | Persistent requirement registry (`requirements` table), dependency-aware selection (highest priority first, dependencies must be VERIFIED), weighted evidence-based progress (`verifiedWeight / requiredWeight × 100`) with an explanation string and status counts. |
| `src/prompts.ts` | §4 Stage 5 Prompt Generation | Builds structured prompts (project, objective, scope, security, testing, acceptance criteria, reporting) and stores an immutable version history per task (`prompt_versions` table) with SHA-256 content hash. |
| `src/review.ts` | §4 Stage 8 Independent Review | Local evidence review from hash-verified evidence and acceptance criteria (`PASS` / `FAIL` / `PARTIALLY_PASS` / `BLOCKED` / `NEEDS_APPROVAL`), pending external review queue for ChatGPT/MCP or user, and external review submission. External `PASS` is rejected unless the task is completed and has verified evidence. A task is never labelled ChatGPT-reviewed without an actual submitted external decision. |
| `src/orchestrator.ts` | §4, §5, §9 Autonomous Orchestration | Persistent loop (state stored in `orchestrator_state`): plan → create task → dispatch → evidence → review → correction → next task → verified completion. Handles both modes, bounded corrections per requirement (default 2), blocking at the cap, approval pause, pause/resume/cancel, iteration limit (`limit_reached`), clarification stop, stable correction tasks, and workflow task order. |
| `src/notifications.ts` | §13 Notification System | Three independent channels (desktop toast, desktop sound with volume, Telegram Bot API). Persisted settings, duplicate prevention (`UNIQUE(event_key, channel)`), idempotent retry of failed deliveries only, event filtering, failed tasks never emit success notifications, Telegram bot token is read from environment only (never stored in SQLite or logged). |
| `src/api-server.ts` + `public/index.html` | §12 Web Dashboard + local API | Loopback-only HTTP server (node:http, zero new dependencies), refuses non-loopback hosts, constant-time Bearer auth on all `/api/*` routes, Origin check, body size limit, sanitized errors. Dashboard page (vanilla HTML/JS, no external assets) for overview, project authorization, orchestrator control, tasks/reports/diff/tests, approvals, verified progress, pending reviews, notification settings/deliveries. |

### 1.2 Database migration v3 (`apps/local-runtime`)

Added migration 3 `autonomy_intelligence_notifications` with tables:
`requirements`, `prompt_versions`, `review_decisions`, `orchestrator_state`,
`notification_settings`, `notification_deliveries` plus indexes and foreign keys.
Migration is sequential and transactional; startup integrity and foreign-key checks still run.

### 1.3 New app `@relay/dashboard` (`apps/dashboard`)

`src/cli.ts` composes LocalRuntime + agent registry + pipeline + autonomy services + notifications
+ loopback API server and prints the dashboard URL and local session token to the operator console.
Run with `pnpm run dashboard` after `pnpm run build`.

### 1.4 Windows desktop launcher (`apps/desktop/RelayDesktop.ps1`)

PowerShell launcher that starts the local dashboard API if needed, waits for `/health`, and opens
the dashboard as a Windows app window (Microsoft Edge `--app=` mode, default browser fallback).

### 1.5 Configuration

`.env.example` documents `RELAY_API_HOST`, `RELAY_API_PORT`, `RELAY_API_TOKEN`,
`RELAY_TELEGRAM_BOT_TOKEN`, `RELAY_TELEGRAM_CHAT_ID`.

---

## 2. Verification evidence (real commands run)

| Check | Command | Result |
| --- | --- | --- |
| Workspace typecheck | `pnpm run typecheck` (contracts, local-runtime, agent-adapters, autonomy, mcp-server, dashboard) | PASS (exit 0) |
| Workspace build | `pnpm run build` | PASS (exit 0) |
| Local runtime tests (migration v3 + existing runtime suite) | `pnpm --filter @relay/local-runtime run test` | PASS: 17 passed, 2 skipped (symlink/Windows-only skips) |
| Autonomy tests | `pnpm --filter @relay/autonomy run test` | PASS: 9/9 tests |
| ESLint on new/changed code | `pnpm exec eslint packages/autonomy apps/dashboard apps/local-runtime/src/database/migrations.ts` | PASS (0 problems) |

Autonomy tests cover (with real LocalRuntime SQLite DB, real state machine, real
`TaskExecutionPipeline` + git diff collection, fake in-process agent adapter and fake notification
transports):
- mode detection table and ambiguity handling;
- dependency-aware requirement selection and weighted progress math;
- review engine: external PASS rejected without evidence, local verdict, pending queue, external override;
- notification independence (sound OFF keeps desktop/telegram), duplicate prevention, retry idempotency;
- continuous-mode run to verified completion + prompt version history;
- failure → correction task → success; permanent failure → blocked at correction cap (no infinite loop);
- pause/resume, single-scope task run, ambiguous instruction creates no tasks;
- API server: non-loopback refusal, 401 without token, 403 cross-origin, dashboard HTML served,
  requirements endpoint, notification settings PUT, unauthorized project start rejected.

---

## 3. Still open / not verified (honest status)

| Plan item | Status | Note |
| --- | --- | --- |
| Real ChatGPT MCP session | NOT VERIFIED | No ChatGPT client is connected in this environment. The 9 canonical MCP tools from Phase 2 remain unchanged. Review submission and requirement/progress endpoints exist on the local dashboard API; exposing them as extra MCP tools is not done to preserve the authoritative 9-tool registry and its tests. |
| Real Claude Code / Codex / Gemini CLIs | NOT VERIFIED | Not installed on this host; orchestrator tests use an in-process fake adapter. |
| Windows toast / sound default transports | NOT VERIFIED | Tests inject fake transports. The default PowerShell-based notifier/sound player was not executed (no UI/sound check was performed). |
| Telegram live delivery | NOT VERIFIED | Tested with a fake sender; no real bot token is configured. |
| Dashboard visual check | NOT VERIFIED | The HTML is served (status 200, content contains title) but was not opened in a browser or visually reviewed. |
| `apps/desktop/RelayDesktop.ps1` | NOT VERIFIED | Script was not executed (would open a GUI window on the user's desktop). |
| Electron Desktop App | NOT IMPLEMENTED | Plan §11 describes Electron; the delivered desktop surface is a Windows launcher for the loopback dashboard, not a packaged Electron app. |
| Windows installer / signing / upgrade / uninstall | NOT IMPLEMENTED | No electron-builder/NSIS packaging or code signing in this cycle. |
| Parallel multi-agent execution / worktrees | NOT IMPLEMENTED | Execution is sequential inside one project (runtime limits concurrency per project directory). |
| Agent selection intelligence (cost, history, reliability) | NOT IMPLEMENTED | Uses registry availability/capability selection, not historical scoring. |
| Remote dashboard access (TLS) | NOT IMPLEMENTED BY DESIGN | API refuses non-loopback binding; remote access stays disabled. |
