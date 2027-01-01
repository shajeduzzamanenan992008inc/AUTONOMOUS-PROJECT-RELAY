# Dashboard Architecture Audit, Specification Integration & Implementation Readiness

**Repository:** `https://github.com/shajeduzzamanenan992008inc/AUTONOMOUS-PROJECT-RELAY.git`
**Branch:** `main`
**HEAD:** `ee44279bf172d28ab628c8487fe92ea89a45fc60` (`Phase 1`)
**Audit date:** 2027-01-01
**Audit host (verified commands):** Windows (Git Bash), Node `v26.13.0`, pnpm `12.31.0`
**Specification audited:** `Plan/Dashboard & Agent Routing Specification.md` (324 lines, untracked at audit time)
**Parent plan:** `Plan/Project Plan.md`
**Mission type:** Evidence-based audit and implementation preparation only. No Dashboard feature was implemented. No commit or push was made.

---

## 0. Evidence rules used in this report

Every statement carries one of these classes:

- **VERIFIED** — confirmed by reading the named source file and/or by running a command whose output is quoted in this report.
- **REPOSITORY CLAIM** — stated in a document, but not confirmed by code or a command in this audit.
- **RECOMMENDATION** — proposed direction; not implemented.

Status labels used for the 12 Dashboard sections:

| Label | Meaning |
| --- | --- |
| `NOT_IMPLEMENTED` | No relevant backend or frontend implementation was found. |
| `PARTIAL` | Some backend/UI/state exists, but one or more specification requirements are missing or unverified. |
| `IMPLEMENTED_NOT_VERIFIED` | Code exists but was not tested or exercised in this audit. |
| `IMPLEMENTED_VERIFIED` | Code exists and a named automated test/command passed in this audit. |

No Dashboard section is marked `IMPLEMENTED_VERIFIED`.

### 0.1 Working tree note

- At audit start, `git status --short` was empty.
- The specification file `Plan/Dashboard & Agent Routing Specification.md` was added to `Plan/` during the audit (file timestamp `Jan 1 09:44`). At audit end, `git status --short` shows exactly:
  - `?? "Plan/Dashboard & Agent Routing Specification.md"`
  - the three new documents created by this audit (untracked until the user commits).
- No tracked file was modified by this audit except the three new documents under `docs/`.

---

## 1. Documentation review summary

### 1.1 Documents read in full or in relevant part

| Document | What was checked | Main finding |
| --- | --- | --- |
| `Plan/Project Plan.md` | Full 24-section master plan | Defines 15 MCP capability areas (§8), Electron desktop + Web Dashboard (Phases 8–9), Continuous/Task modes, notifications, evidence, security. |
| `Plan/Dashboard & Agent Routing Specification.md` | Full 324-line addendum (7 sections) | Defines 12 Dashboard sections, mandatory project-isolated routing/binding rules (§3), UX/data/API requirements (§4–5), 22 acceptance criteria (§6). |
| `README.md` | Full | Several claims conflict with the repository state (package manager, phase status, doc links). |
| `ARCHITECTURE.md` | Architecture summary read | Describes single orchestrator, planner/executor separation, canonical 9 MCP tools, no ChatGPT conversation control. |
| `docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` | Full | Claims autonomy/dashboard/API implemented and tested; lists open items (real CLIs, real ChatGPT, toast/sound, Telegram live, Electron, installer, parallel worktrees). |
| `docs/SECURITY_MODEL.md` | Full | Design baseline; claims Electron folder picker, keytar secret store, `DASHBOARD_BIND` remote option; not all match current code. |
| `docs/AGENT_EXECUTION_SECURITY.md` | Full | Describes shell-free spawning, executable identity, prompt isolation, secret redaction, approval gating, completion gate. |
| `docs/MCP_CONNECTION_GUIDE.md` | Full | States cloud ChatGPT cannot connect directly to localhost/stdio; needs a separately configured bridge/connector/tunnel. |
| `docs/WINDOWS_COMPATIBILITY.md` | Full | Written for a Linux host; says Windows checks `NOT RUN`. Current audit host is Windows. |
| `docs/AGENT_ADAPTERS.md`, `docs/TASK_LIFECYCLE.md`, `docs/TECHNICAL_DECISIONS.md`, `docs/IMPLEMENTATION_ROADMAP.md`, `docs/REPOSITORY_AUDIT.md`, `docs/MEGA_PROMPT_09_*.md` | Full | Contain useful design detail, plus stale package-manager/technology claims and one inconsistent test-count claim. |
| `.env.example` | Full | Lists `RELAY_API_*`, `RELAY_TELEGRAM_*`, `RELAY_MCP_*`, agent binary overrides. No secrets. |
| `.github/workflows/*.yml` | Full | Two YAML files exist; neither is a runnable GitHub Actions workflow (no `on:` / `jobs:`). |

### 1.2 Documentation conflicts and inconsistencies (documented, not silently resolved)

| ID | Conflict / inconsistency | Evidence | Impact on Dashboard work |
| --- | --- | --- | --- |
| `DOC-01` | README says **npm** and `package-lock.json` are authoritative. Actual root scripts call `pnpm`; `pnpm-lock.yaml` exists and `package-lock.json` does not. `docs/TECHNICAL_DECISIONS.md` §11 also says npm. `docs/MEGA_PROMPT_09_FULL_REPOSITORY_AUDIT.md` says pnpm is authoritative. | VERIFIED (`package.json`, root directory listing, `pnpm-workspace.yaml`) | Commands in docs cannot be trusted blindly; roadmap must standardize on pnpm. |
| `DOC-02` | README says “Phase 2 complete … Phase 3+ (Desktop App, Web Dashboard, Telegram, Windows installer, cloud deployment) has **not** started”. The same README table and `docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` say `@relay/autonomy` and `@relay/dashboard` exist, including a loopback API and vanilla HTML dashboard. | VERIFIED (`packages/autonomy`, `apps/dashboard/src/cli.ts`) | Status wording is stale; the Dashboard is partially present, not absent. |
| `DOC-03` | README documentation index links `docs/ARCHITECTURE.md` and `docs/MCP_SERVER.md`. Those files do not exist under `docs/`; `ARCHITECTURE.md` and `MCP_SERVER.md` are in the repository root. | VERIFIED (`docs/` listing) | Broken doc links. |
| `DOC-04` | `docs/TECHNICAL_DECISIONS.md` chooses React + Vite for the Web Dashboard, npm, and tsup for builds. Current Dashboard is a single vanilla HTML file with inline CSS/JS; builds use `tsc`; package manager is pnpm. | VERIFIED (`packages/autonomy/public/index.html`, workspace `package.json` files) | Technology baseline is mixed; spec says implement against existing architecture without unnecessary rewrites. Needs an explicit decision in Phase D0. |
| `DOC-05` | `docs/SECURITY_MODEL.md` describes an Electron folder-picker flow, keytar credential storage, and a `DASHBOARD_BIND` remote option. Current dashboard authorizes projects by typed path in a browser form; Telegram token is read from environment only; the API refuses any non-loopback bind. | VERIFIED (`packages/autonomy/src/api-server.ts`, `packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html`) | Security docs overstate implemented controls. |
| `DOC-06` | `docs/WINDOWS_COMPATIBILITY.md` and `docs/REPOSITORY_AUDIT.md` say the host is Linux (Node 22.24) and Windows execution is `NOT RUN`, and that no `.git` exists. Current audit host is Windows, Node 26.13, with `.git`. | VERIFIED (command output, `git rev-parse`) | Windows status needs refresh; native NTFS/DPAPI/Job-object checks remain unverified regardless. |
| `DOC-07` | `docs/MEGA_PROMPT_09_COMPLETION_REPORT.md` reports “17 of 18 tests pass” and lists only four packages. Current suites contain 5 workspace test suites with 43 executed tests + 2 cancelled/skipped items (details in §7). | VERIFIED (test runs) | Historical count is stale and not comparable. |
| `DOC-08` | Parent plan §8 lists 15 MCP capability areas (project inspection, requirements, prompt submission, review submission, completion reporting, etc.). The authoritative registry and server expose exactly 9 tools. | VERIFIED (`packages/contracts/src/mcp-registry.ts`, `apps/mcp-server/src/server.ts`) | Adding Dashboard/review/routing endpoints to MCP would change the authoritative registry; otherwise these must stay on the authenticated dashboard/runtime API (decision needed in D0). |
| `DOC-09` | Parent plan Phases 8–9 describe an Electron desktop app. Actual desktop surface is `apps/desktop/RelayDesktop.ps1`, a PowerShell launcher for the loopback dashboard in Microsoft Edge app mode. | VERIFIED (`apps/desktop/RelayDesktop.ps1`) | Electron remains NOT IMPLEMENTED; spec says Windows desktop-based product, not necessarily Electron. |
| `DOC-10` | Spec §2.10 requires sound volume `0–100%`. Current settings store `soundVolume` as a number in `0..1`; the HTML input is labelled `(0-1)`. | VERIFIED (`packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html`) | Needs a deliberate unit conversion or contract change. |
| `DOC-11` | Spec §2.11 says remote access requires explicitly configured secure transport and authentication. Current API hard-refuses non-loopback binding altogether. | VERIFIED (`packages/autonomy/src/api-server.ts` + autonomy test) | Current behavior is stricter than the spec; product decision needed before any remote mode. |
| `DOC-12` | Spec adds Connection Profiles, Project-Agent Bindings, routing policies, prompt envelopes, delivery attempts, and binding audit history. None of these exist in the database schema, contracts, API, or UI. | VERIFIED (migration v1–v3, code search for `binding_id`, `chat_connection_id`, `routing_policy`, etc.) | This is new required architecture, not a Dashboard-only cosmetic task. |
| `DOC-13` | The user’s Bridge-only product boundary conflicts with any assumption that cloud ChatGPT can reach local Relay directly. Repository docs already state the constraint; no bridge implementation exists in the repo. | VERIFIED (`docs/MCP_CONNECTION_GUIDE.md`, `ARCHITECTURE.md`, no bridge code found) | Audit must not claim ChatGPT connection capability beyond local MCP client support. |
| `DOC-14` | Parent plan §7.3 expects parallel execution/isolated worktrees. Current runtime limits `maxConcurrentPerProject = 1` and marks an agent busy for any second use, so the same agent cannot run concurrently even for another project. | VERIFIED (`apps/local-runtime/src/config/config.ts`, `packages/agent-adapters/src/registry.ts`, `packages/agent-adapters/src/pipeline.ts`) | Multi-project concurrency requirements in spec §3.4 need explicit process/workspace design. |
| `DOC-15` | Parent plan requires project requirement retrieval, review submission, and completion reporting via MCP. Review/progress endpoints exist only on the Dashboard API, not as MCP tools. | VERIFIED (`apps/mcp-server/src/server.ts`, `packages/autonomy/src/api-server.ts`) | Real ChatGPT review flow is limited today; must be documented honestly. |

---

## 2. Repository audit summary

### 2.1 Root configuration and workspaces

**VERIFIED** layout:

```text
AUTONOMOUS-PROJECT-RELAY/
├── package.json                 # root scripts build/typecheck/test call pnpm --filter
├── pnpm-workspace.yaml          # packages/*, apps/*
├── pnpm-lock.yaml               # present; package-lock.json absent
├── tsconfig.base.json
├── eslint.config.mjs
├── .github/                     # preserved governance kit + 2 config-only YAML files
├── Plan/                        # Project Plan.md + new Dashboard & Agent Routing Spec
├── docs/                        # 24 existing docs before this audit
├── packages/
│   ├── contracts/               # @relay/contracts: types, Zod schemas, 9-tool MCP registry, 10 JSON schemas, vendored zod copy
│   ├── agent-adapters/          # @relay/agent-adapters: registry, pipeline, Claude/Codex/Gemini adapters
│   └── autonomy/                # @relay/autonomy: mode detection, requirements, prompts, review, notifications, orchestrator, loopback API + public/index.html
├── apps/
│   ├── local-runtime/           # @relay/local-runtime: SQLite v3, authz, policy, supervisor, engine, recovery, event bus, audit log
│   ├── mcp-server/              # @relay/mcp-server: 9 tools via stdio or loopback Streamable HTTP
│   ├── dashboard/               # @relay/dashboard: composition CLI (no tests, no own API code)
│   └── desktop/                 # RelayDesktop.ps1 (PowerShell launcher; never executed in this audit)
├── server.js + public/          # dev preview inspector only (NOT the dashboard/runtime)
└── .env.example
```

**VERIFIED findings:**

- Root `package.json` scripts use `pnpm --filter ...`; `pnpm run typecheck` and `pnpm run build` pass.
- `eslint.config.mjs` ignores `node_modules`, `dist`, `.github`, `docs`, `public`, `package-lock.json`, `bun.lock` — but **not** `packages/contracts/zod/**`.
- Root dependency list includes `express` (used only by the dev preview `server.js`) and dev tools. Workspaces declare their own deps (`zod`, `@modelcontextprotocol/sdk`, `vitest`, `better-sqlite3`, `keytar`).
- `apps/dashboard` has `build`, `typecheck`, `start` scripts only; it has no `test` script and is not included in the root `test` script.
- `.github/workflows/codeql.yml` and `dependency-graph.yml` contain descriptive YAML (for example top-level `language: typescript`, `package-manager:`) but no GitHub Actions `on:`/`jobs:` structure. There is no CI workflow that runs typecheck, build, or tests.
- `.github/workflows/dependency-graph.yml` lists internal packages but omits `@relay/autonomy` and `@relay/dashboard`.

### 2.2 Persistence / schema

**VERIFIED** in `apps/local-runtime/src/database/migrations.ts` (schema version **3**; test asserts `toBe(3)` at `apps/local-runtime/tests/local-runtime.test.ts:107`):

| Migration | Tables added/affected |
| --- | --- |
| v1 `initial_schema` | `projects`, `project_authorizations`, `workflows`, `tasks`, `workflow_steps`, `execution_events`, `task_evidence`, `agent_execution_sessions`, `approval_requests`, `audit_events` |
| v2 `hardening_integrity_and_claims` | `task_evidence.project_id`, `agent_execution_sessions.executable_sha256`, partial unique index on active sessions per task |
| v3 `autonomy_intelligence_notifications` | `requirements`, `prompt_versions`, `review_decisions`, `orchestrator_state`, `notification_settings`, `notification_deliveries` |

**Missing tables for the new specification (VERIFIED absent):**

- ChatGPT/MCP connection profiles.
- Persisted agent records/configurations (agent state is in memory in `AgentRegistry`; only probe data, not persisted).
- Project-agent bindings and binding audit history.
- Prompt envelopes / delivery attempts / delivery queue.
- Execution routing tuple (`binding_id`, `chat_connection_id`, `execution_id` provenance) on tasks/evidence/sessions.
- Application settings beyond `notification_settings`.

### 2.3 Existing backend capabilities that can be reused

| Capability | Where | Evidence |
| --- | --- | --- |
| Loopback HTTP API with constant-time Bearer auth, Origin check, body cap, sanitized errors | `packages/autonomy/src/api-server.ts` | Code read; autonomy API test passed. |
| Project authorization (consent-gated realpath allowlist, containment, traversal/NUL/UNC/device/symlink checks, allowedOps) | `apps/local-runtime/src/authorization/project-authorization.ts` | Code read; local-runtime tests passed. |
| Command execution policy (allowlisted canonical executable + SHA-256, shell:false, metachar/`..`/`--`/`cd`/out-of-scope path denial, env allowlist, risk gating) | `apps/local-runtime/src/policy/command-policy.ts` | Code read; local-runtime tests passed. |
| Process supervisor (pre-spawn DB claim, project ownership check, persisted approval check, per-project concurrency limit, timeout, cancellation, output caps/sanitization) | `apps/local-runtime/src/supervisor/process-supervisor.ts` | Code read. |
| Task engine state machine, evidence content hash, completion gate (`reviewAndComplete` only), retries/escalation | `apps/local-runtime/src/orchestration/task-engine.ts` | Code read; local-runtime tests passed. |
| Agent registry + 3 CLI adapters + pipeline (authorization, approval, agent selection, prompt build, evidence, git diff, review gate) | `packages/agent-adapters/src/*` | Code read; tests fail on Windows only due to shebang fixture (see §7). |
| MCP server with 9 canonical tools (stdio + optional loopback HTTP) | `apps/mcp-server/src/{server,transports,config,cli}.ts` | Code read; 3/4 tests pass on Windows; 1 fails on fixture shebang. |
| Autonomy: mode detection, requirement registry, weighted progress, prompt versions, review engine, orchestrator, notifications | `packages/autonomy/src/*` | Code read; 9/9 tests pass. |
| Recovery service (startup reconciliation, interrupted sessions, high-risk escalation, no auto-complete) | `apps/local-runtime/src/recovery/recovery-service.ts` | Code read. |
| Audit log + execution events (SQLite) | `apps/local-runtime/src/events/*` | Code read. |

### 2.4 Existing Dashboard implementation

**VERIFIED** current Dashboard is:

- One HTML file `packages/autonomy/public/index.html` (413 lines) with inline CSS and inline JavaScript.
- Served by `startRelayApiServer` at `/` and `/dashboard`.
- CSP allows `'unsafe-inline'` for script and style.
- Browser stores the Bearer token in `localStorage` under `relayToken`.
- The UI has **8 flat sections**: Runtime Overview, Projects, Autonomous Orchestrator, Tasks, Verified Progress & Requirements, Approval Center & Pending Reviews, Notification Settings, Agents.
- No sidebar navigation, no 12-section navigation, no connection center, no agent manager controls, no routing/binding screen, no prompt relay center, no live execution monitor, no recovery center, no security center, no system settings, no real-time updates (manual Refresh only), no search/filter, no report center.
- No session cookie, no CSRF token, no rate limiting.

### 2.5 Existing API endpoints (VERIFIED)

From `packages/autonomy/src/api-server.ts`:

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Returns status, schema version, runtime lifecycle state. No auth. |
| GET | `/`, `/dashboard` | Serves the static HTML dashboard. No auth. |
| GET | `/api/overview` | Projects, orchestrator states, progress, agents, notification settings, pending review count, recovery report. |
| GET | `/api/projects` | Authorized project list. |
| POST | `/api/projects/authorize` | Registers project with consent flag and allowed ops. No revoke route. |
| GET | `/api/tasks` | Task summary list (optional `projectId`). |
| GET | `/api/tasks/:taskId` | Task + evidence (diff/tests/stdout/stderr/hash) + prompts + reviews + latest 200 events. |
| POST | `/api/tasks/:taskId/approve` | Approves an `awaiting_approval` task. |
| POST | `/api/tasks/:taskId/deny` | Denies approval. |
| POST | `/api/tasks/:taskId/review` | Submits external review (`mcp_client` or `user`). |
| GET | `/api/agents` | Lists agent info from registry. No refresh/probe action, no enable/disable. |
| GET/POST | `/api/requirements` | Progress/list or create requirement. No update/delete. |
| GET | `/api/reviews/pending` | Completed tasks without external review. |
| POST | `/api/orchestrator/start` | Starts orchestrator for project (mode auto/explicit). |
| GET | `/api/orchestrator/:projectId` | Orchestrator state. |
| POST | `/api/orchestrator/:projectId/(pause\|resume\|cancel\|run)` | Project-level controls. |
| GET/PUT | `/api/notifications/settings` | Get/update notification settings. |
| POST | `/api/notifications/test` | Sends test notification across enabled channels. |
| POST | `/api/notifications/retry` | Retries failed deliveries. |
| GET | `/api/notifications/deliveries` | Delivery history (latest 100). |

**Not available:** connection profiles, bindings, prompt envelopes/deliveries, execution sessions, process list, stop-all-agents, task cancel, audit log list, events stream/SSE/WebSocket, system settings, backup, reports list/search/export, security status, credential status.

### 2.6 Security and credential management

**VERIFIED strengths:**

- API refuses non-loopback hosts (`127.0.0.1`, `localhost`, `::1` only); tested.
- Bearer token checked with `crypto.timingSafeEqual`; random token generated when not provided.
- Origin check rejects non-loopback origins; tested.
- 1 MiB body cap; JSON parse errors handled; error text sanitized.
- Project paths validated with realpath, traversal/NUL/UNC/device/drive-relative/symlink checks.
- Command policy denies shells and injection tokens; canonical executable identity + SHA-256; env allowlist excludes secret-like names; provider keys only injected at spawn from `inheritedSecretEnvKeys`.
- Sanitizer redacts tokens and strips control/zero-width characters; evidence is content-hashed; completion only through `reviewAndComplete`.
- MCP loopback HTTP transport has optional Bearer token and loopback-only bind; non-loopback rejected.
- Telegram bot token is read from `RELAY_TELEGRAM_BOT_TOKEN` only; never written to SQLite or returned by settings API.

**VERIFIED gaps / risks:**

- Browser token stored in `localStorage` (XSS-exposed if any script injection occurs; CSP allows inline script).
- No session cookie, no CSRF token, no rate limiting; only single shared Bearer token.
- No Content-Security-Policy without `'unsafe-inline'`; all script/style inline.
- `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts` exists but is **not exported** from `apps/local-runtime/src/index.ts` and **not imported anywhere** in source (code search found only definitions and docs). It uses `keytar` when available and otherwise an XOR+base64 file fallback with a hardcoded key that its own comment calls “NOT cryptographically secure”; it uses a separate `better-sqlite3` metadata DB. It is not connected to Telegram or any other secret.
- `better-sqlite3` and `keytar` are declared dependencies of `@relay/local-runtime`, but the runtime database uses `node:sqlite`; `better-sqlite3` is only used by the unused secret store.
- `apps/desktop/RelayDesktop.ps1` was not executed (would open a GUI window); launcher token is printed in console and pasted by the user.
- Cloud ChatGPT cannot connect to a localhost/stdio MCP server without a separately configured bridge/tunnel; no bridge exists in this repo.

### 2.7 Notifications

**VERIFIED** implementation in `packages/autonomy/src/notifications.ts`:

- Three channels: `desktop`, `sound`, `telegram`.
- Settings in `notification_settings` (`desktopEnabled`, `soundEnabled`, `soundVolume` 0..1, `telegramEnabled`, `telegramChatId`, `enabledEvents`).
- `notify()` delivers each enabled channel independently. Disabling one channel does not gate another.
- Duplicate prevention: `notification_deliveries` has `UNIQUE(event_key, channel)`; an existing `delivered` row is returned without re-delivery.
- Retry: only `failed`/`pending` rows with `attempts < 5` are retried; retry increments attempts only on retry path.
- Event mapping: runtime events `task.completed`, `task.failed`, `task.timeout`, `task.approval_required`, `task_escalated` are handled in `attachToRuntime()`. Orchestrator also calls `notify()` for limit reached (`stalled_execution`), approval needed, correction cap escalation, and project completion.
- Failed tasks use title `FAILURE — TASK FAILED` or `FAILURE — AGENT CRASH`; never the success title.
- Default transports: Windows PowerShell WinForms `NotifyIcon` toast and WPF `MediaPlayer` playing `C:\Windows\Media\Windows Notify System Generic.wav`; Telegram Bot API via `fetch`.
- Default transports are not exercised without injected fakes; platform check requires `win32`.

**VERIFIED gaps relative to spec §2.10 / §7:**

| Requirement | Finding |
| --- | --- |
| Desktop sound ON/OFF independent | Backend + basic UI present; automated test passed (sound OFF kept desktop + Telegram). |
| Volume 0–100% | Stored as `0..1`; UI labels `0-1`; spec says 0–100%. |
| Event preferences in UI | API accepts `enabledEvents`; UI has no event selection controls. |
| Sound selection | No sound choice; fixed Windows WAV file. |
| Recovery notification | `enabledEvents` includes `recovery`, but `attachToRuntime()` does not handle `recovery_initiated`; no `type: "recovery"` call exists. |
| Stalled execution alert | Only emitted when orchestrator iteration limit is reached; no stalled-process detector. |
| Agent crash alert | Detection only when a task fails with `failure.kind === "agent_crash"` (for example during recovery) or title mapping; there is no direct `agent.crashed` runtime event. |
| Runtime failure alert | `runtime_failure` type exists in settings but nothing emits it. |
| API/rate-limit/network failure alerts | Agent error classification exists (`rate_limited`, `quota_exceeded`, `provider_unavailable`), but no dedicated notification event type/mapping. |
| Completion message fields | Task completion title/body includes task title, status, evidence hash; it lacks project name, review/testing status, remaining requested tasks, and report reference. Project completion includes verified progress and remaining count. |
| Test connection validation | Test button sends a notification; no Telegram token/chat validation endpoint. |
| Secure Telegram credential storage | Token is env-only (not stored, not logged). The OS credential store module is unused and has a weak XOR fallback; DPAPI behavior is unverified. |
| Desktop/sound live delivery | Unverified in this audit (would show UI/play sound). Telegram live delivery unverified (no token configured). |

### 2.8 Agent adapters and execution routing surface

**VERIFIED**:

- `AgentRegistry.selectAgent({ preferredAgentId })`:
  - If `preferredAgentId` is given: returns that adapter only when probe status is `AVAILABLE`, `busyTaskId === null`, and capabilities match; otherwise returns `null`.
  - If no preferred agent is given: returns the first entry that is `AVAILABLE`, not busy, and capability-matching.
  - Registry keeps `busyTaskId` in memory only; it is cleared when execution ends or fails.
- `TaskExecutionPipeline.executeTask(taskId, { preferredAgentId })`:
  - Verifies project authorization for the task working directory with `requiredOp = risk === "read" ? "read" : "write"`.
  - Evaluates queued task dependencies and high-risk approval.
  - Chooses `desiredAgentId = options.preferredAgentId ?? task.agentId ?? null`.
  - Calls `registry.selectAgent({ preferredAgentId: desiredAgentId })`.
  - If no adapter is found, marks the task `failed` with `provider_unavailable` and does not try another agent. **This is fail-closed for an explicitly requested agent, not a binding check.**
  - If no agent was requested (`null`), auto-selects any available agent — this is not compatible with the spec default exclusive binding rule.
  - Uses `auth.resolvedRealpath` as working directory and spawns through `ProcessSupervisor`.
- `ProcessSupervisor` verifies the task exists in DB, belongs to the requested project, is in `dispatched` state, the project is active with an active authorization row, approval is persisted and unexpired for high-risk tasks, and the SQLite active-session unique index is free. Per-project active session count is checked against `maxConcurrentPerProject = 1`.
- MCP `submit_task` accepts an arbitrary `agentId` (session-scoped contract validates format `agent_...`), does not check that the agent is available, and queues the task (execution only via `autoExecute` flag, which is `false` in CLI config). No connection profile or binding is involved.
- `prompt_versions` stores prompts generated internally by `PromptRegistry.recordForTask()`; the pipeline itself builds its prompt directly from the task via `buildPrompt()` and does not read `prompt_versions`. Incoming prompts from ChatGPT are not stored as envelopes.

### 2.9 CI/CD and test infrastructure

- No runnable GitHub Actions workflow runs build/typecheck/tests (see §2.1).
- `packages/contracts/tests` (Vitest), `apps/local-runtime/tests` (Vitest), `packages/agent-adapters/tests` (Vitest), `packages/autonomy/tests` (Vitest), `apps/mcp-server/tests` (Vitest).
- `apps/dashboard` has no test script and no tests.
- Root `test` script does not include `@relay/dashboard`.
- No UI/e2e test tooling (no Playwright, no browser tests).
- No routing/binding tests, no wrong-agent tests, no cross-project routing tests, no concurrent-agent tests, no binding-change-during-execution tests, no workspace/worktree isolation tests.
- Existing security tests: local-runtime adversarial tests (`SEC-001`…`SEC-005`, `INT-001`, `REL-001`, `REL-002`), MCP auth/origin/loopback tests, autonomy API auth/origin/non-loopback test.

---

## 3. Audit of the 12 Dashboard sections

Complexity scale (planning estimate, single engineer): **S** ≤ 1 day, **M** 2–4 days, **L** 5–10 days, **XL** > 10 days. All phases are elaborated in `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md`.

### 3.1 Overview — `PARTIAL`

- **Existing implementation (VERIFIED):** `/api/overview` returns runtime lifecycle state, schema version, projects, orchestrator states, requirement progress, agent info, notification settings, pending external review count, and startup recovery report. UI shows runtime pill, schema/projects/pending-review text, projects table, agents table, tasks table, and orchestrator state JSON.
- **Relevant source files:** `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html`, `apps/local-runtime/src/runtime.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/requirements.ts`.
- **Backend API availability:** Partial (`GET /api/overview`). No aggregate execution counts, no connection/MCP/ChatGPT health, no recent alerts/events list, no resource indicators.
- **Frontend UI availability:** Partial (basic summary only, within one flat page).
- **Persistence requirements:** Read-only aggregation from existing tables; new data needed for connections, bindings, prompt deliveries, and execution routing tuples (Phases D1–D6).
- **Security requirements:** Auth + loopback + no secret exposure; unavailable values must be labelled unavailable, not fabricated.
- **Missing functionality:** MCP server and ChatGPT connection health; connected/available agent distinction; active/queued/completed/failed/blocked execution counts; current execution and delivery/execution state; recent events/alerts; resource/health indicators; explicit unavailable markers.
- **Required tests:** Overview reflects real DB state; counts match tasks/sessions/bindings; missing subsystems reported unavailable (no fake values); auth required.
- **Implementation dependencies:** D1 (data model), D2–D6 (sources for metrics), D10 (UI).
- **Estimated complexity:** **M**.

### 3.2 Connection Center — `NOT_IMPLEMENTED`

- **Existing implementation (VERIFIED):** MCP server supports stdio (default) and optional loopback Streamable HTTP (`/mcp`) with optional Bearer token; config is via environment variables. Dashboard API exposes `/health` only. No connection profile record, no ChatGPT integration state, no last-successful-communication tracking, no reconnect action, no diagnostics endpoint. README/MCP guide documents that cloud ChatGPT cannot reach localhost/stdio directly without a separately configured bridge/connector/tunnel.
- **Relevant source files:** `apps/mcp-server/src/config.ts`, `apps/mcp-server/src/transports.ts`, `apps/mcp-server/src/cli.ts`, `docs/MCP_CONNECTION_GUIDE.md`, `packages/autonomy/src/api-server.ts`.
- **Backend API availability:** None for connection profiles. `/health` reports runtime state/schema only.
- **Frontend UI availability:** None.
- **Persistence requirements:** `chat_connection_profiles` (identity, transport type, endpoint, auth mode/secret reference, enabled state, created/updated by), communication status/last success/error, diagnostics references. Secrets never stored in plaintext.
- **Security requirements:** Loopback-only default; no fake browser-tab/conversation binding; secret masking; redacted diagnostics; auth on all APIs; explicit decision on remote transport (currently refused).
- **Missing functionality:** Connection profile CRUD; MCP server status/endpoint display; authentication status; health/last-success; test connection and reconnect; sanitized diagnostics/log viewer; honest ChatGPT capability statement.
- **Required tests:** Profile validation; secret never returned; test-connection reports failure honestly; non-loopback refused; unauthorized access denied; diagnostics sanitized.
- **Implementation dependencies:** D1 (schema/contracts), D3 (backend), D10 (UI).
- **Estimated complexity:** **L**.

### 3.3 AI Agent Manager — `PARTIAL`

- **Existing implementation (VERIFIED):** `AgentRegistry` registers Claude Code, Codex, Gemini CLI adapters; `probeAll(runtime, env)` resolves executables via realpath, probes versions with `execFile` (`shell:false`, 5 s timeout), checks presence of required API key env vars, emits `agent.detected/available/unavailable`. `/api/agents` returns `AgentInfo` (id, slug, displayName, binaryPath, status, capabilities, lastProbedAt). UI shows a simple table (id, name, status, binary path).
- **Relevant source files:** `packages/agent-adapters/src/{registry,base-cli-adapter,claude-code-adapter,codex-adapter,gemini-cli-adapter,types}.ts`, `packages/contracts/src/contracts.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html`.
- **Backend API availability:** Read-only list (`GET /api/agents`). No probe refresh, enable/disable, configuration, test action, history, or health detail.
- **Frontend UI availability:** Partial (table only).
- **Persistence requirements:** Agent enable/disable and limits/config persisted (none today; registry state is in memory); execution history already in `agent_execution_sessions` (not exposed).
- **Security requirements:** Never claim an agent is installed until probe verifies executable + version; never expose API key values (presence only); configuration validation; server-side disabled-state enforcement.
- **Missing functionality:** Enable/disable persisted state and enforcement in selection; test availability/connection action; config editing (binary path, permitted capabilities); active executions and recent history; health/error detail; custom compatible local agents; busy status visibility; per-agent permissions.
- **Required tests:** Disabled agent excluded and dispatch fails closed; probe refresh updates state; missing binary reports unavailable; no fake installed status; config validation; history endpoint.
- **Implementation dependencies:** D1 (persistence), D4 (backend), D10 (UI).
- **Estimated complexity:** **M**.

### 3.4 Agent Routing & Binding — `NOT_IMPLEMENTED`

- **Existing implementation (VERIFIED):** None of the binding model exists. No `binding_id`, `project_id` + `chat_connection_id` + `agent_id` mapping, routing policy, binding history, or effective-route display. Dispatch selects `options.preferredAgentId ?? task.agentId ?? null`; `AgentRegistry.selectAgent` auto-selects any available agent when the preferred id is null. If an explicit preferred agent is unavailable, the pipeline fails the task (`provider_unavailable`) and does not fall back to another agent.
- **Relevant source files:** `packages/agent-adapters/src/{pipeline,registry}.ts`, `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/orchestrator.ts`, `apps/mcp-server/src/server.ts`.
- **Backend API availability:** None.
- **Frontend UI availability:** None.
- **Persistence requirements:** Bindings with `binding_id`, `project_id`, `chat_connection_id`, `agent_id`, `routing_policy`, `enabled`, `created_at`, `updated_at`, `created_by`; immutable routing tuple on tasks/prompt envelopes/executions; binding audit events; unique/exclusivity constraints; explicit approved fallback route.
- **Security requirements:** Server-side enforcement immediately before dispatch; fail closed on missing/disabled/ambiguous/invalid/mismatched binding; project A never routed via project B; binding changes never reroute queued/running executions; reassignment requires stop/recovery/re-dispatch with explicit authorization; audit actor and time; sanitized reasons.
- **Missing functionality:** All of it (see §4 for detailed routing audit). This is the critical path and must precede any routing UI.
- **Required tests:** Wrong-agent delivery blocked; missing/disabled/ambiguous binding blocked; Project A prompt via Project B binding blocked; unavailable agent blocked; binding change during running does not reroute; explicit fallback only when configured+approved; queued task retains stored routing tuple; recovery preserves tuple; audit records; concurrent same-project/same-agent protection.
- **Implementation dependencies:** D1 (contracts/schema), D2 (runtime enforcement), D3 (connection profile identity), D10 (UI).
- **Estimated complexity:** **L** (critical, security-sensitive).

### 3.5 Prompt Relay Center — `NOT_IMPLEMENTED`

- **Existing implementation (VERIFIED):** `PromptRegistry` builds a structured engineering prompt and stores immutable versions per task in `prompt_versions` (task_id, project_id, version, content, content_hash, generator). `TaskExecutionPipeline.buildPrompt()` builds its own prompt from the task; ChatGPT-authored prompt envelopes, binding validation result, delivery queue, delivery states, retry, and delivery history are absent. MCP `submit_task` accepts task fields, not a prompt envelope.
- **Relevant source files:** `packages/autonomy/src/prompts.ts`, `packages/agent-adapters/src/pipeline.ts`, `apps/mcp-server/src/server.ts`, `packages/autonomy/src/api-server.ts`.
- **Backend API availability:** None for relay envelopes/deliveries.
- **Frontend UI availability:** None.
- **Persistence requirements:** `prompt_envelopes` (envelope id, project_id, chat_connection_id, agent_id, binding_id, task_id, execution_id, prompt version/immutable content/hash, received_at, binding validation result), `prompt_delivery_attempts` (state pending/delivered/rejected/failed, attempts, timestamps, sanitized error).
- **Security requirements:** Reject before dispatch when tuple does not match active authorized binding; sanitize preview; do not treat this as a prompt authoring/generation UI; no prompt injection of raw agent output.
- **Missing functionality:** Envelope intake, sanitized preview, identifiers display, binding validation result, delivery queue/state, pending/delivered/rejected/failed states, retry of eligible failed deliveries, delivery history/timestamps.
- **Required tests:** Envelope mismatch rejected before dispatch; accepted delivery moves through states; retry idempotent/eligible only; project-A envelope cannot use project-B route; sanitized preview; history ordering.
- **Implementation dependencies:** D2 (binding enforcement), D3 (connection profile), D6 (relay backend), D10 (UI).
- **Estimated complexity:** **L**.

### 3.6 Execution Monitor — `PARTIAL`

- **Existing implementation (VERIFIED):** Task state machine statuses persisted (`created`, `queued`, `blocked_waiting_deps`, `awaiting_approval`, `dispatched`, `running`, `collecting_evidence`, `reviewing`, `completed`, `failed`, `cancelled`, `escalated`, `rejected`); `execution_events` records events; `agent_execution_sessions` stores session id, task/project/agent ids, pid, command id, executable, SHA-256, args, working dir, status, exit code, signal, timings, byte counts, truncation, error; `GET /api/tasks` lists task summaries; `GET /api/tasks/:id` returns latest 200 task events and sanitized stdout/stderr (after execution). UI has a tasks table and task detail with approve/deny. Orchestrator has project-level pause/resume/cancel/run. Engine has `cancelTask`; supervisor has `terminateTask` and `terminateAll`.
- **Relevant source files:** `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/orchestration/state-machine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/events/event-bus.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/src/orchestrator.ts`.
- **Backend API availability:** Partial (task list/detail; orchestrator controls). No sessions/executions list, no live stream, no task-level stop/cancel route, no pause/resume task route, no stalled detector.
- **Frontend UI availability:** Partial (task table + detail; no live logs, no process identity/elapsed, no monitor controls).
- **Persistence requirements:** Already has sessions/events; add API exposure and optional heartbeat/stall timestamps; add SSE event streaming; bindings/execution routing tuple (D1–D2).
- **Security requirements:** Controls operate only on the selected authorized execution/project; no cross-project process impact; sanitized output; auth on stream; audit every control action.
- **Missing functionality:** Execution/session API; live or refreshed sanitized output stream; agent/process identity; project/execution identity; start/elapsed/exit display; pause/resume/stop controls where supported; timeout/crash/stalled/API-limit/network alerts; scoped stop-all-agents; stalled detection (elapsed threshold/heartbeat).
- **Required tests:** Stop only selected execution; other project process continues; SSE requires auth and sanitizes output; stalled detection fires once; timeout/crash alerts; cancel state consistency; control audit.
- **Implementation dependencies:** D2, D4, D5 (backend), D10 (UI).
- **Estimated complexity:** **L**.

### 3.7 Response & Report Center — `PARTIAL`

- **Existing implementation (VERIFIED):** Evidence stored in `task_evidence`: sanitized stdout/stderr, diff JSON (path, sha256, added, removed, unified), test results JSON (total/passed/failed/skipped/duration/suites/raw optional), filesChanged, metrics, contentHash, project_id. `review_decisions` stores local/external review outcomes. MCP tools return report/diff/test results/status/history. Task detail API returns evidence (capped sanitized stdout 65 536 chars, stderr 32 768 chars), prompts, reviews, events. UI renders evidence and reviews in task detail.
- **Relevant source files:** `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/execution/{acceptance,diff-collector,sanitizer}.ts`, `packages/autonomy/src/review.ts`, `apps/mcp-server/src/server.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html`.
- **Backend API availability:** Partial (single task detail). No report list/search/filter/export; no report comparison; no git status evidence; no separate build-results field; no provenance binding/connection/execution IDs; no return-to-ChatGPT status.
- **Frontend UI availability:** Partial (task detail only).
- **Persistence requirements:** Existing evidence/review/prompt tables; add build result field if required, execution routing tuple (`binding_id`, `chat_connection_id`, `execution_id`, prompt id) and report/provenance linkage; report query indexes.
- **Security requirements:** Sanitized/redacted output; evidence integrity hash; report never attached to another project's task (existing ownership checks); export must be sanitized; secrets masked.
- **Missing functionality:** Agent report/execution summary field (adapter summary is not persisted separately); created/modified/deleted manifest; git status; build results; report history/comparison; return-to-ChatGPT/tool-retrieval status; report search/filter/export; clear three-way distinction in UI between agent-reported success, verified evidence, and ChatGPT review decision (backend gates completion, but UI does not label ChatGPT review status); provenance fields.
- **Also verified:** Neither `apps/dashboard/src/cli.ts` nor `apps/mcp-server/src/cli.ts` configures a `verificationRunner`. In production CLI composition, `tests_pass` evidence is therefore not collected (`verificationRunner` is injected only in tests). This limits test-evidence claims.
- **Required tests:** Provenance retained in report; cross-project evidence/report rejected (existing `INT-001` + review ownership test); report search/filter; export sanitization; created/modified/deleted manifest; return-to-ChatGPT status reflects pending external review; agent-claimed success without evidence fails completion (existing).
- **Implementation dependencies:** D1, D2, D6 (envelope/prompt provenance), D7 (backend), D10 (UI).
- **Estimated complexity:** **L**.

### 3.8 Execution Control — `PARTIAL`

- **Existing implementation (VERIFIED):** Mode detection (`detectExecutionMode`) returns continuous/task mode or `requiresClarification`; ambiguous instructions start no work. Orchestrator persists state (phase, status, plan, checkpoint, iterations, activeTaskId, lastError), runs continuous/task modes, creates requirement tasks, pauses on approval, creates corrections up to cap, stops on completion/blocked/limit_reached, and exposes `start`, `pause`, `resume`, `cancel`, `run` via API/UI. Approval gating for `destructive`/`push` tasks is backend-enforced. Retry policy default `maxRetries: 2`.
- **Relevant source files:** `packages/autonomy/src/execution-mode.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html`, `apps/local-runtime/src/orchestration/task-engine.ts`.
- **Backend API availability:** Partial (project-level start/pause/resume/cancel/run; task approve/deny).
- **Frontend UI availability:** Partial (form + 4 buttons + JSON state text; no structured status/scope summary, retry count, loop state view, approval center, stop-all-agents).
- **Persistence requirements:** Existing `orchestrator_state`, `tasks`, `approval_requests`; add task-level control/audit and routing tuple.
- **Security requirements:** No silent scope expansion; Task Completion mode stops after requested task; high-risk approval persisted and verified before spawn; explicit confirmation for material actions; auth on all controls.
- **Missing functionality:** Structured mode/scope summary; retry limit/count display/edit; approval-required/paused dedicated center; loop state visualization; stop-all-agents; task-level start/pause/resume/stop; user-facing explanation when blocked/clarification needed; confirmation for scope-changing actions.
- **Required tests:** TaskCompletion stops after requested task (existing autonomy test suggests behavior; must stay); Continuous continues within backlog only; ambiguous instruction creates no tasks (existing); approval required blocks dispatch until persisted approval (existing local-runtime); control actions scoped to project; stop-all terminates only active executions.
- **Implementation dependencies:** D2, D5 (backend controls), D10 (UI).
- **Estimated complexity:** **M**.

### 3.9 Recovery & Event Center — `PARTIAL`

- **Existing implementation (VERIFIED):** `RecoveryService.recover()` runs at runtime startup; marks open execution sessions `interrupted`; reports still-alive PIDs without killing unrelated processes; escalates interrupted high-risk (`destructive`/`push`) tasks; marks other in-flight tasks failed with `agent_crash` and applies retry policy; preserves queued/created/awaiting-approval/dependency-blocked tasks; records audit entries; emits `recovery_initiated`; returns `RecoveryReport`. Overview returns last recovery report. Event bus persists events; task detail returns recent events.
- **Relevant source files:** `apps/local-runtime/src/recovery/recovery-service.ts`, `apps/local-runtime/src/runtime.ts`, `apps/local-runtime/src/events/{event-bus,audit-log}.ts`, `packages/autonomy/src/api-server.ts`.
- **Backend API availability:** Partial (recovery report in overview; task events in task detail). No recovery history list, resume-eligibility endpoint, resume action with outcome, or full event/audit listing.
- **Frontend UI availability:** None (only raw recovery report inside overview JSON/response; not rendered).
- **Persistence requirements:** Existing `execution_events`, `audit_events`, `orchestrator_state`; add recovery run records/checkpoint detail if needed; preserve routing tuple on recovery (requires D1–D2).
- **Security requirements:** Never auto-complete interrupted work; never resume high-risk work without explicit re-authorization; preserve project/execution/binding/task identity; sanitized error detail; killed processes only those owned by runtime.
- **Missing functionality:** Recovery & event center UI; recovery history; explicit resume eligibility/outcome; stalled execution detection (currently only orchestrator iteration limit); API/rate-limit/network/MCP failure event capture; recovery notification wiring; binding identity preservation on recovery/re-dispatch.
- **Required tests:** Interrupted session/task reconciliation (existing local-runtime tests); high-risk escalation without auto-retry (existing); recovery report idempotent; recovery never marks completed (existing engine guard); resume eligibility respects approval; recovery preserves routing tuple (planned).
- **Implementation dependencies:** D2 (routing tuple), D5 (event/control API), D8 (notification), D10 (UI).
- **Estimated complexity:** **M/L** (backend mostly exists; center/UI and routing-provenance work remain) — **L**.

### 3.10 Notification Center — `PARTIAL`

- **Existing implementation (VERIFIED):** See §2.7. Backend service, persisted settings, independent channel delivery, dedupe, retry, deliveries API. UI settings block + test/retry + deliveries table (latest 20).
- **Relevant source files:** `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html`, `apps/local-runtime/src/recovery/recovery-service.ts`.
- **Backend API availability:** Partial (`GET/PUT /api/notifications/settings`, `POST /test`, `POST /retry`, `GET /deliveries`).
- **Frontend UI availability:** Partial (toggles/chat id/volume 0–1/test/retry/deliveries table; no event preference controls or sound selection).
- **Persistence requirements:** Existing settings/deliveries tables; add delivery fields if message content/provenance changes; credential reference only (no secret in DB).
- **Security requirements:** Independent channels; secrets never exposed/committed/logged; secure credential storage; idempotent delivery; failure never success.
- **Missing functionality:** Volume 0–100% mapping; event preference UI; sound selection; recovery/stalled/runtime_failure/API-limit/network notifications; Telegram test/connection validation; credential-store integration for Telegram token (currently env-only); completion message enrichment (project, review/testing status, remaining tasks, report reference); UI history filters.
- **Required tests:** Independence (existing test passed); duplicate prevention (existing); idempotent retry (existing); failed task never success (code inspection; add explicit test); recovery/stalled/crash notifications fire once; volume clamping 0–100%; Telegram credential never in API/log/DB; live Windows/Telegram checks marked unverified.
- **Implementation dependencies:** D8 (backend hardening), D10 (UI). Related: D5 events.
- **Estimated complexity:** **M**.

### 3.11 Security & Permissions — `PARTIAL`

- **Existing implementation (VERIFIED):** See §2.6. Backend enforces loopback bind refusal, Bearer token, loopback Origin, body limit, project path authorization, command policy, approval gating, audit log, evidence hashing, sanitizer/redaction, MCP loopback/token checks. UI shows projects and authorize form (typed path + consent checkbox + allowed ops).
- **Relevant source files:** `packages/autonomy/src/api-server.ts`, `apps/local-runtime/src/authorization/project-authorization.ts`, `apps/local-runtime/src/policy/command-policy.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/events/audit-log.ts`, `apps/mcp-server/src/transports.ts`, `packages/autonomy/public/index.html`.
- **Backend API availability:** Partial. No audit log endpoint, no security overview, no credential status, no revoke route, no per-agent permission management, no settings/security policy API.
- **Frontend UI availability:** Partial (only projects table + authorize form).
- **Persistence requirements:** Existing `projects`, `project_authorizations`, `approval_requests`, `audit_events`, `agent_execution_sessions`; add security policy/config persistence as needed; credential metadata only.
- **Security requirements:** No public exposure by default; remote access only with explicit secure transport + auth (currently refused — stricter); secrets masked; server-side authorization; audit inspection read-only.
- **Missing functionality:** Security & permissions center UI; audit log inspection API/UI; credential storage status; per-project/per-agent permission UI and enforcement; destructive-operation approval policy management; security alerts; project revoke/suspend API/UI; machine-readable auth/session status; auth hardening (HttpOnly session cookie, CSRF, rate limiting, strict CSP without unsafe-inline, remove localStorage token); remote secure mode (decision needed).
- **Required tests:** Audit list auth + pagination; revoke prevents dispatch; settings changes audited; session/CSRF/rate-limit tests; strict CSP; no secret in API responses/logs; non-loopback refusal (existing).
- **Implementation dependencies:** D3, D4, D8, D9 (backend), D10 (UI).
- **Estimated complexity:** **L**.

### 3.12 System Settings — `NOT_IMPLEMENTED`

- **Existing implementation (VERIFIED):** Configuration is through environment variables (`.env.example`) and constructor options: DB path, API host/port/token, Telegram token/chat ID, MCP transport/host/port/token, agent binary overrides. Notification settings have an API/UI. No general settings API/UI, no application version endpoint (only `/health` with schema version/runtime state), no backup, no retention, no diagnostics, no update settings.
- **Relevant source files:** `.env.example`, `apps/dashboard/src/cli.ts`, `apps/mcp-server/src/config.ts`, `apps/local-runtime/src/config/config.ts`, `packages/contracts/src/contracts.ts` (`CONTRACTS_VERSION`), `packages/autonomy/src/api-server.ts`.
- **Backend API availability:** None beyond notification settings and `/health`.
- **Frontend UI availability:** None.
- **Persistence requirements:** `app_settings` (validated, typed, audited), connection profiles, agent config, backup/recovery metadata; secrets only as references/env names or secure store metadata.
- **Security requirements:** Validate and audit every configuration change; mask secrets; do not allow unsafe bind/public exposure; do not permit timeout/binary path values that weaken policy without validation; backup file path validation.
- **Missing functionality:** Runtime/MCP configuration view/edit; agent executable/config settings; connection profile management; timeout/retry defaults view/edit; storage/retention settings; backup (for example `VACUUM INTO`) and recovery settings; version/diagnostics; update settings; secret masking.
- **Required tests:** Settings validation (reject invalid values), audit entry per change, secret masking, backup creates valid DB copy and non-loopback unchanged, read access requires auth.
- **Implementation dependencies:** D1, D3, D4, D9 (backend), D10 (UI).
- **Estimated complexity:** **M/L** — **L**.

---

## 4. Critical audit: project-isolated agent routing

### 4.1 What the runtime enforces today (VERIFIED)

| Check | Location | Enforcement |
| --- | --- | --- |
| Project registered/active and path within authorized realpath | `ProjectAuthorizationService.verifyAccess` called in `createTask`, `TaskExecutionPipeline.executeTask`, `ProcessSupervisor.execute`, `CommandExecutionPolicy.evaluate` | Server-side |
| Operation permission (`read`/`write`) | `verifyAccess(..., requiredOp)` | Server-side |
| Task belongs to requested project | `ProcessSupervisor.execute` DB claim compares `taskRow.project_id` to `request.projectId` | Server-side |
| Task state must be `dispatched`; project active; active authorization row | Supervisor DB claim | Server-side |
| High-risk approval persisted and unexpired | Supervisor checks `approval_requests` + `task.approved_at`; ignores bare caller boolean | Server-side |
| Evidence belongs to task/project; content hash integrity | `reviewAndComplete()` and `ReviewEngine.reviewWithLocalEvidence` | Server-side |
| Explicit preferred agent unavailable | Pipeline fails task with `provider_unavailable`; no fallback | Server-side (fail closed) |
| One active execution per task | In-memory map + DB partial unique index | Server-side |
| Per-project concurrency cap | `maxConcurrentPerProject = 1` counted from active sessions | Server-side |
| Agent busy while executing task | `AgentRegistry.markBusy` / `selectAgent` excludes busy | In-memory only |
| Audit of authorization/policy/spawn/evidence/approval/review/task events | `audit_events` table | Server-side |

### 4.2 What is missing or unsafe for the new specification (VERIFIED)

1. **No binding entity at all.** No `binding_id`, `chat_connection_id`, `routing_policy`, enabled flag, creator, or binding history table/API exists. Code search for `binding_id`, `chat_connection_id`, `routing_policy`, `connection_profile` found matches only in the new specification document.
2. **No ChatGPT connection profile.** MCP config is process-level environment settings; there is no persisted profile or authenticated identity per connection. MCP stdio has no per-client identity; loopback HTTP token is optional and global.
3. **No pre-dispatch tuple validation.** The pipeline has no check for `project_id + chat_connection_id + agent_id + binding_id + task_id + execution_id + prompt_id` matching an active authorized binding. It only checks project authorization, task status, approval, and preferred-agent availability.
4. **Wrong-agent risk when no agent is specified.** When `task.agentId` is `null` and `options.preferredAgentId` is `null`, `registry.selectAgent({})` silently chooses the first available agent that matches capabilities. Under the specification's exclusive-binding default this is unsafe: dispatch must fail closed if no explicit binding assigns an agent.
5. **MCP can request any agent id without route validation.** `submit_task` passes `args.agentId` straight into `createTask`; validation is format-only (`agent_...`). No check that the project is bound to that agent/connection.
6. **No immutable routing tuple on tasks or sessions.** `tasks` stores only `agent_id`; `agent_execution_sessions` stores `task_id`, `project_id`, `agent_id`; neither stores binding/connection/prompt/execution route identity. Reports/evidence/notifications do not carry binding/connection/execution provenance.
7. **No binding-change protection.** Because bindings do not exist, there is no rule preventing a binding edit from rerouting queued/running work; there is also no stop/recovery/re-dispatch procedure.
8. **No project-scoped delivery queue.** Tasks have project id and orchestrator state is per project, but there is no project-scoped prompt queue, no delivery attempts, and no cross-project route isolation check beyond working-directory authorization.
9. **No workspace/worktree isolation.** Execution is sequential per project (`maxConcurrentPerProject = 1`), and parallel worktree isolation is not implemented (`docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` lists it as not implemented).
10. **Shared-agent concurrency is blocked, not coordinated.** `AgentRegistry` marks an agent busy globally and excludes it from selection for any project. Two different projects cannot use the same agent concurrently, even if the spec permits it with isolation. (This is safe against collisions but does not meet the spec's multi-project shared-agent capability.)
11. **Execution identity is not surfaced as `execution_id`.** `agent_execution_sessions` has an id, but there is no API/UI exposure and no linkage to prompt envelope or report.
12. **No fallback route configuration.** No explicit fallback route can be defined or approved; the only behavior is fail-closed for explicit agent and auto-select for a null agent.

### 4.3 Routing conclusion

- The existing runtime provides strong **project path isolation** and an **evidence completion gate**, and it fails closed when an explicitly requested agent is unavailable.
- It **cannot** safely support the specification's manual `ChatGPT Connection ID → Project ID → AI Agent ID → Binding ID → Task ID → Execution ID` routing today, because there is no connection profile, no binding model, no pre-dispatch binding validation, no routing tuple provenance, and a null-agent auto-selection path.
- A UI-only routing restriction would be insufficient and would not meet spec §3.2/§5. Backend routing enforcement (Roadmap Phase D2) must be implemented and tested **before** any routing controls are exposed in the Dashboard.
- Existing working behavior must be preserved: project authorization, command policy, supervisor claims, evidence hashing, review gate, approvals, and the 9-tool MCP registry.

### 4.4 Required routing tests (none exist today)

Planned automated tests (Roadmap D2/D6; status: **NOT WRITTEN**):

1. Missing binding blocks dispatch and writes sanitized audit event.
2. Disabled binding blocks dispatch.
3. Binding with mismatched project blocks dispatch.
4. Binding with mismatched connection profile blocks dispatch.
5. Project A prompt cannot be delivered through Project B binding.
6. Wrong agent id in envelope differs from binding agent blocks dispatch.
7. Unavailable/disabled agent blocks dispatch; no fallback to another agent.
8. Explicit fallback route works only when configured and approved; otherwise blocked.
9. Editing/disabling binding does not change route of queued or running execution.
10. Reassignment of running execution requires stop + explicit authorized re-dispatch.
11. Multiple projects with separate agents execute with isolated working directories/context.
12. Same agent shared across projects is either safely coordinated or blocked with clear reason.
13. Recovery preserves task/project/execution/binding identity.
14. Evidence/report retains provenance and cannot attach to another project.
15. Binding CRUD requires explicit confirmation for material changes and writes audit history.

---

## 5. ChatGPT connection reality check

**VERIFIED facts:**

- **No ChatGPT Connection Profile exists.** There is no database table, API, or UI for connection profiles. The closest existing configuration is process environment for the MCP server (`RELAY_MCP_TRANSPORT`, `RELAY_MCP_HOST`, `RELAY_MCP_PORT`, `RELAY_MCP_TOKEN`) in `apps/mcp-server/src/config.ts`.
- **Supported MCP transport:** `stdio` (default; local process launch) and optional loopback-only Streamable HTTP at `http://127.0.0.1:<port>/mcp`. Non-loopback bind is refused by code and tested. No SSE server endpoint, no WebSocket, no public endpoint, no TLS, no OAuth login.
- **Authentication:** stdio relies on local process trust (no token in CLI default). Loopback HTTP supports optional Bearer token via `RELAY_MCP_TOKEN`; if unset, the CLI prints a warning that the endpoint is unauthenticated. Origin check allows only loopback origins. There is no user account/session system and no per-connection identity.
- **How ChatGPT calls Relay tools:** A ChatGPT/MCP client can call Relay only if (a) the client supports MCP tool calling, and (b) that client can reach the MCP server (local/desktop connector for local transport, or a separately configured bridge/TLS tunnel for cloud). The server exposes exactly 9 tools: `submit_task`, `get_task_status`, `get_agent_report`, `get_code_diff`, `get_test_results`, `request_correction`, `get_task_history`, `list_authorized_projects`, `list_available_agents`. It is client-invoked only; Relay cannot send a tool call to the client.
- **How Relay returns reports:** Through client tool-call responses (`get_agent_report` sanitized stdout/stderr/content hash/files changed; `get_code_diff`; `get_test_results`; `get_task_status`; `get_task_history`). There is no push to ChatGPT.
- **Operations that require an active ChatGPT tool interaction:** All planning, prompt authoring, evidence review, correction/next-prompt decisions in the ChatGPT loop. Review submission and pending-review listing exist on the authenticated Dashboard API (`POST /api/tasks/:id/review`, `GET /api/reviews/pending`) with `reviewer: "mcp_client" | "user"`, but they are **not** among the 9 MCP tools. A real ChatGPT session therefore cannot submit a review through the MCP tools as currently exposed; a user or Dashboard API caller must do it.
- **Background conversation injection:** Not supported and not implemented. The repository explicitly documents that MCP does not independently create new messages inside an existing ChatGPT conversation. Relay cannot discover, select, or control arbitrary ChatGPT browser tabs or conversations. No bridge code exists in this repository.
- **Submission execution behavior:** The MCP CLI sets `autoExecuteSubmittedTasks: false`, so `submit_task` creates/queues a task but does not execute it unless another component (Dashboard orchestrator or pipeline call) runs it. There is no MCP tool to execute a queued task directly.
- **Verification status:** No real ChatGPT MCP session was verified in this audit; no real ChatGPT client is connected. `docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` also marks real ChatGPT MCP session `NOT VERIFIED`.

**Implication for Dashboard design:** Connection Center must represent real MCP connection configurations and their actual local status. It must not present a ChatGPT browser tab, conversation selector, or “send to ChatGPT” control as functional unless a real supported bridge exists. “Return-to-ChatGPT” status can only report tool-retrieval/pending-external-review state, not a delivered ChatGPT conversation message.

---

## 6. Notification audit summary

| Spec requirement | Status | Evidence |
| --- | --- | --- |
| Desktop notifications ON/OFF | `IMPLEMENTED_NOT_VERIFIED` (backend + UI; default PowerShell transport not run) | `notifications.ts` (`desktopEnabled`, `createWindowsDesktopNotifier`), UI `nDesktop` |
| Desktop sound ON/OFF | `IMPLEMENTED_NOT_VERIFIED` (transport not run) | `soundEnabled`, `createWindowsSoundPlayer` |
| Sound volume 0–100% | `PARTIAL` (stores 0–1) | `soundVolume` clamp 0..1, UI numeric 0–1 |
| Telegram ON/OFF | `PARTIAL` (logic + UI; live unverified; token env-only) | `telegramEnabled`, `createTelegramSender`, `.env.example` |
| Independent channels | `IMPLEMENTED_VERIFIED` | Autonomy test `notifications: independent channels, dedupe, idempotent retry` passed |
| Success/failure distinction | `IMPLEMENTED_NOT_VERIFIED` (explicit failure titles; no acceptance test asserting failure-never-success) | `notify` calls in `handleRuntimeEvent` |
| Duplicate prevention | `IMPLEMENTED_VERIFIED` | `UNIQUE(event_key, channel)` + existing test |
| Idempotent retry | `IMPLEMENTED_VERIFIED` | `retryFailedDeliveries()` + existing test (`retriedAgain === 0`) |
| Agent crash alert | `PARTIAL` | Maps task failure kind `agent_crash` to crash title; no dedicated crash event; recovery marks tasks with `agent_crash` |
| Stalled execution alert | `PARTIAL` | Only orchestrator iteration-limit notification emits `stalled_execution`; no stalled process detector |
| Recovery alert | `PARTIAL` | Recovery event `recovery_initiated` exists; no notification handler/subscription; `recovery` type unused |
| Runtime failure alert | `NOT_IMPLEMENTED` | `runtime_failure` type declared; no emitter found |
| API/rate-limit/network alerts | `PARTIAL` | Agent failure classification supports rate-limit/quota; no dedicated notification type |
| Secure Telegram credential storage | `PARTIAL` | Token read from env only (not DB/UI/log). Unused `windows-sqlite-secret-store.ts` has keytar attempt + weak XOR fallback; not wired; DPAPI unverified |
| Live delivery verification | `NOT VERIFIED` | Tests use fake notifier/sound/Telegram; real Windows toast/sound and real Telegram not executed |

---

## 7. Testing and quality audit

### 7.1 Commands run and actual results

Environment: Windows, Git Bash, Node `v26.13.0`, pnpm `12.31.0`.

| # | Command | Exit | Actual result |
| --- | --- | --- | --- |
| 1 | `pnpm run typecheck` (contracts, local-runtime, agent-adapters, autonomy, mcp-server, dashboard) | `0` | PASS; all six `tsc --noEmit` invocations completed with no errors. |
| 2 | `pnpm run build` (same six workspaces) | `0` | PASS; all six `tsc --project tsconfig.json` builds completed. |
| 3 | `pnpm run test` (root script) | `1` | FAIL — stopped in `@relay/agent-adapters` after 6/6 tests failed. Root script did not reach autonomy or mcp-server. |
| 4 | `pnpm --filter @relay/contracts run test` | `0` | PASS — 1 file, **20 passed (20)**. |
| 5 | `pnpm --filter @relay/local-runtime run test` | `0` | PASS — 1 file, **17 passed, 2 skipped (19)**. Skipped tests are the two `it.skipIf(!canCreateSymlinks())` symlink tests (symlink creation not available on this host). |
| 6 | `pnpm --filter @relay/agent-adapters run test` | `1` | FAIL — 1 file, **6 failed (6)**. Failing tests: discovers executables; reports availability honestly; executes all 3 CLI adapters; classifies errors/timeout/cancellation/truncation; duplicate execution guard; TaskExecutionPipeline with real git diff/approval/review gate. All are fixture-based CLI adapter tests. |
| 7 | `pnpm --filter @relay/autonomy run test` | `0` | PASS — 1 file, **9 passed (9)**. Covers mode detection, requirement registry/progress, review workflow, notifications independence/dedupe/retry, orchestrator continuous/correction/pause/clarification, local API auth/origin/dashboard/requirements/settings. |
| 8 | `pnpm --filter @relay/mcp-server run test` | `1` | FAIL — 1 file, **1 failed, 3 passed (4)**. Failing: full MCP task lifecycle (submit/execute/report/diff/tests/correction/history); passing: 9-tool registry, unauthorized/high-risk/audit checks, loopback/Bearer/Origin HTTP test. |
| 9 | `pnpm run lint` | `1` | FAIL — **7330 problems (7327 errors, 3 warnings)**. Majority come from vendored `packages/contracts/zod/**` files that `eslint.config.mjs` does not ignore. |
| 10 | `pnpm exec eslint <workspace src + tests>` (scoped) | `1` | FAIL — **9 errors, 0 warnings** in: `apps/local-runtime/src/security/windows-filesystem-security.ts` (unused imports/vars, useless assignment, unused config arg), `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts` (`no-explicit-any`, empty block), `apps/local-runtime/src/supervisor/process-supervisor.ts` (unused `WindowsProcessTreeTerminator` import). |
| 11 | `pnpm run format:check` | `1` | FAIL — **920 files** would be reformatted (vendored zod, docs/Plan Markdown, lockfile, and other files). |
| 12 | `pnpm exec prettier --check <workspace src + tests>` (scoped) | `1` | FAIL — **43 files** would be reformatted. |

### 7.2 Failure analysis

- **Agent-adapters and MCP lifecycle failures (7 tests):** The test fixtures in `packages/agent-adapters/tests/agent-adapters.test.ts` and `apps/mcp-server/tests/mcp-server.test.ts` create POSIX shebang scripts (`#!/usr/bin/env node`) and execute them with `shell: false`. On Windows these cannot be spawned as executables directly. This matches the explanation recorded in `docs/MEGA_PROMPT_09_FULL_REPOSITORY_AUDIT.md` and `docs/MEGA_PROMPT_09_COMPLETION_REPORT.md` (“POSIX shebang scripts cannot spawn with `shell: false` on Windows”). The test assertions were not changed and no failure was hidden. Root cause is in the test fixture; production adapter code is not proven broken by these tests on Windows, and it is also not verified by them.
- **Lint failures:** Lint is not clean at repository level. Scoped errors are pre-existing in files outside the Dashboard scope. This audit did not fix them (strict scope rules; unrelated work preserved).
- **Format failures:** Prettier check is not clean. No formatting was applied in this audit.
- **CI:** No runnable GitHub Actions build/test workflow exists to catch these automatically.

### 7.3 Existing test coverage relevant to Dashboard/routing

| Test area | Existing coverage | Missing coverage required by spec |
| --- | --- | --- |
| Security boundaries | `local-runtime` adversarial tests `SEC-001`…`SEC-005`, `INT-001`, `REL-001`, `REL-002`; autonomy API auth/origin/non-loopback; MCP loopback/Bearer/Origin | Session/CSRF/rate-limit, strict CSP, audit-log API, credential status |
| Routing/bindings | None | All 15 routing cases in §4.4 |
| Cross-project isolation | Path authorization + task/project ownership + evidence ownership tests | Project A prompt cannot use Project B binding; report provenance; concurrent project execution isolation; shared-agent isolation |
| Agent unavailability | Adapter probe tests (existing but failing on Windows fixture) | Binding enforcement blocks unavailable agent; disabled agent excluded |
| Binding change during execution | None | Required |
| Concurrent agents/projects | `maxConcurrentPerProject = 1` in code; duplicate execution test (failing on Windows fixture) | Multiple agents across projects; shared-agent coordination; workspace/worktree isolation |
| Notification independence/dedupe | Autonomy tests passed | Recovery/stalled/runtime failure events; volume 0–100; message content; credential store |
| Dashboard UI | None (HTML served 200 only; not visually verified) | 12-section navigation, states, real-control behavior, accessibility, manual visual check |

No test result was invented or hidden. No skipped/failed test was reported as passed.

---

## 8. Audit conclusion

### 8.1 Verified facts

1. The repository builds and typechecks cleanly on Windows with Node 26.13 / pnpm 12.31.
2. Tests that run without POSIX shebang fixtures pass: contracts 20/20, local-runtime 17 pass + 2 skipped, autonomy 9/9.
3. Seven fixture-based tests fail on Windows because the fixtures are POSIX shebang scripts spawned with `shell: false`.
4. Repository lint and Prettier checks fail; most lint errors are vendored zod files; 9 lint errors and 43 formatting files are in workspace source/tests.
5. The existing Dashboard is a single flat 8-section HTML page with inline script/style and localStorage Bearer token. None of the 12 specified sections is complete.
6. The existing runtime has strong project path authorization, command policy, supervisor claims, approval gating, evidence hashing, a completion gate, audit logging, and notifications with independent channels/dedupe.
7. There is no connection profile, no project-agent binding, no routing policy, no prompt envelope/delivery queue, no binding validation before dispatch, and no routing provenance in the current code or schema.
8. The default selection path auto-picks an available agent when no agent id is set; explicit missing agent fails closed. Neither is a binding check.
9. The authoritative MCP surface remains 9 client-invoked tools. Cloud ChatGPT cannot reach localhost/stdio without a separately configured bridge/tunnel; no bridge exists here. Relay cannot inject messages into an inactive ChatGPT conversation.
10. Secret store code exists in `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts` but is unused and has a weak XOR fallback; Telegram token comes from environment only.
11. Documentation contains multiple stale or conflicting claims (package manager, phase status, doc links, tech stack, Windows verification status, test counts).
12. There are no runnable CI workflows.

### 8.2 Remaining blockers / risks

1. **Routing safety is absent.** Do not expose routing/binding controls until backend enforcement exists and tests pass (spec §3, §6).
2. **Connection identity is absent.** Binding requires a real `chat_connection_id`; MCP transport and auth must define how a connection profile is identified and authenticated.
3. **Parent-plan conflicts need explicit decisions:** Electron vs launcher/vanilla dashboard; MCP tool set (stay at 9 vs expand); remote access (keep refused vs explicit secure mode); credential store (env vs keytar/DPAPI); package manager/docs reconciliation; Windows test fixture strategy.
4. **Test baseline is red on Windows** for 7 fixture tests; must be fixed without weakening assertions before relying on them in CI.
5. **Real external verification is missing:** real Claude/Codex/Gemini CLIs, real ChatGPT MCP session, real Windows toast/sound, real Telegram delivery, native Windows NTFS/DPAPI/Job-object checks, Electron/packaged installer/signing.
6. **Production test evidence gap:** dashboard and MCP CLIs do not configure `verificationRunner`, so `tests_pass` acceptance evidence is not collected in production composition.
7. **Notification wiring gaps:** recovery, stalled, runtime-failure, API-limit/network alerts and message content fields are incomplete.
8. **Security hardening gaps:** localStorage token, inline script CSP, no rate limiting/session/CSRF, no audit API, no credential-store integration.

### 8.3 Recommendations (not implemented)

- Follow `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md` starting with **Phase D0** (baseline/decisions) and **Phase D1–D2** (contracts, schema v4, runtime routing enforcement) before any Dashboard routing UI.
- Keep the 9-tool MCP registry authoritative unless the user explicitly approves a versioned registry change; put new Dashboard/connection/binding operations on the authenticated runtime API and, where needed, add versioned MCP contracts with tests.
- Treat all “not implemented” Dashboard facilities as missing; do not present placeholder controls.
- Reconcile documentation only after product decisions are approved, preserving existing docs and history.

---

## 9. Related deliverables

- `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md` — dependency-aware phases.
- `docs/DASHBOARD_REQUIREMENT_TRACEABILITY.md` — requirement-to-code/phase/test matrix.
