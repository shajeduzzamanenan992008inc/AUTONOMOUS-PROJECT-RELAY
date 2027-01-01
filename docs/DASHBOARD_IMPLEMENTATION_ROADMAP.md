# Dashboard Implementation Roadmap

**Specification:** `Plan/Dashboard & Agent Routing Specification.md`
**Parent plan:** `Plan/Project Plan.md`
**Audit baseline:** `docs/DASHBOARD_ARCHITECTURE_AUDIT.md`
**Baseline HEAD:** `ee44279` (branch `main`)
**Status:** Planning document only. No Dashboard implementation is included in this mission.

---

## 1. Roadmap rules

- Complete phases in dependency order. Do not build routing UI before backend routing enforcement (Phases D1–D2) is implemented and verified.
- Each phase must leave existing working functionality intact (project authorization, command policy, supervisor, evidence gate, notifications, MCP 9-tool registry).
- Do not add a second planning brain, prompt-generation engine, or review brain inside Relay. ChatGPT remains planner/reviewer within supported tool/session flow. Relay transports, enforces, executes, stores, and reports.
- Do not silently resolve parent-plan conflicts. Decisions listed in D0 must be explicitly approved and recorded.
- Do not claim a phase complete without real tests, real command output, and updated documentation.
- Keep the 9-tool MCP registry unchanged unless the user explicitly approves a registry change. New Dashboard operations use the authenticated runtime API; if MCP exposure is required, add it as a versioned contract change with tests.
- No commit/push/deploy in this mission.

**Status values for tracking:** `TODO`, `IN_PROGRESS`, `BLOCKED`, `DONE_VERIFIED`. All phases are currently `TODO`.

---

## 2. Phase overview

| Phase | Name | Priority | Depends on | Plan estimate |
| --- | --- | --- | --- | --- |
| D0 | Baseline stabilization, decisions, CI | High | — | S–M |
| D1 | Dashboard/routing contracts and migration v4 | High | D0 | M |
| D2 | Runtime routing enforcement (fail-closed pre-dispatch) | **Critical** | D1 | L |
| D3 | Connection profile backend and diagnostics | High | D1 | L |
| D4 | AI Agent Manager backend | Medium | D1, D3 | M |
| D5 | Execution monitor, control, events/SSE, recovery backend | High | D2, D4 | L |
| D6 | Prompt Relay Center backend | High | D2, D3 | L |
| D7 | Response & Report Center backend with provenance | High | D2, D6 | L |
| D8 | Notification hardening and secure credential integration | Medium | D4, D5 | M |
| D9 | Security & Permissions Center and System Settings backend | High | D3, D4, D8 | L |
| D10 | Dashboard UI shell and 12 sections | High | D2–D9 | L–XL |
| D11 | Windows integration, acceptance matrix, documentation | High | D0–D10 | M–L |

Effort scale: **S** ≤ 1 day, **M** 2–4 days, **L** 5–10 days, **XL** > 10 days (single engineer planning estimate, not a commitment).

---

## Phase D0 — Baseline stabilization, decision register, CI

**Objective:** Make the verification baseline reproducible and resolve the documentation/architecture conflicts that would otherwise cause rework.

**Files / modules affected:**
- Test fixtures: `packages/agent-adapters/tests/agent-adapters.test.ts`, `apps/mcp-server/tests/mcp-server.test.ts` (replace POSIX-shebang fixtures with cross-platform invocation, for example `process.execPath` running a JS script path; keep all assertions).
- Lint/format scope: `eslint.config.mjs`, `.prettierignore`, affected workspace source files (only to fix existing lint errors or explicitly ignore vendored `packages/contracts/zod/**`).
- CI: `.github/workflows/` new workflow for typecheck/build/test/lint (do not remove existing governance files).
- Docs: `README.md`, `docs/TECHNICAL_DECISIONS.md`, `docs/SECURITY_MODEL.md`, `docs/WINDOWS_COMPATIBILITY.md` — reconcile only after decisions below.
- Test script coverage: include `apps/dashboard` tests (or explicitly place dashboard backend tests in an existing covered workspace).

**Required decisions (record in a short decision note before coding D1):**
1. Package manager: keep pnpm (current scripts/lockfile) and correct docs.
2. Dashboard technology: keep existing vanilla HTML/JS + node:http API (recommended: no rewrite) vs React/Vite (docs claim); native desktop remains launcher vs Electron (Electron not implemented).
3. MCP tool surface: keep authoritative 9 tools; decide whether any new capability needs a versioned registry addition (recommended: keep 9 for this roadmap and use runtime API).
4. Connection profile identity for MCP: how `chat_connection_id` is assigned/authenticated (per-server profile id in config/env, per-token profile mapping, stdio local profile).
5. Remote access: keep hard-refuse non-loopback (recommended until TLS/session design is approved) vs explicit secure remote mode.
6. Credential storage: wire keytar/DPAPI for Telegram token or keep env-only; reject the XOR fallback.
7. Existing-task compatibility under exclusive routing: define migration so no silent unbound dispatch bypass exists.

**Required contracts and APIs:** None new; freeze decisions.

**Backend work:** Fix Windows test fixtures; fix or scope lint/format errors; add runnable CI workflow.

**Frontend work:** None.

**Security considerations:** Do not weaken any test assertion or security check to make tests pass. Do not commit secrets. Preserve `.github/` assets.

**Automated tests:** Full workspace typecheck, build, all five package suites on Windows, lint, format check; CI run.

**Acceptance criteria:**
- `pnpm run typecheck`, `pnpm run build` pass.
- All workspace test suites pass on Windows with no hidden skips beyond documented platform checks (or skips are explicitly justified).
- Lint and format checks have a documented, reproducible scope and pass within that scope.
- Decision register approved and recorded.

**Dependencies:** None.

**Risks:** Changing test fixtures must not make tests weaker; touching vendored zod ignore could affect lint policy; doc reconciliation could be mistaken for implementation proof.

---

## Phase D1 — Contracts and database migration v4 for Dashboard/routing entities

**Objective:** Define the persistent and typed foundation for connection profiles, bindings, routing policies, prompt envelopes, deliveries, execution routing tuples, and app settings. No dispatch behavior changes in this phase.

**Files / modules affected:**
- `packages/contracts/src/contracts.ts` and/or new `packages/contracts/src/dashboard-contracts.ts` (+ export from `packages/contracts/src/index.ts`).
- `apps/local-runtime/src/database/migrations.ts` (migration v4 `dashboard_control_center`), `apps/local-runtime/src/database/database.ts` if helpers needed.
- `apps/local-runtime/tests/local-runtime.test.ts` (schema version assertion and migration tests).
- New repository/service modules under `apps/local-runtime/src/routing/` or `apps/local-runtime/src/dashboard/`.

**Required contracts and APIs (planned):**
- Types and Zod validators:
  - `ChatConnectionProfile` (`connection_id`, `name`, `transport` in `stdio|loopback_http|external_bridge`, endpoint/config, `auth_mode`, `enabled`, timestamps, `created_by`).
  - `ProjectAgentBinding` (`binding_id`, `project_id`, `chat_connection_id`, `agent_id`, `routing_policy` in `exclusive|manual_confirm`, `enabled`, `created_at`, `updated_at`, `created_by`).
  - `ApprovedFallbackRoute` (optional explicit route with approval/audit).
  - `PromptEnvelope` (`prompt_id`, `project_id`, `chat_connection_id`, `agent_id`, `binding_id`, `task_id`, `execution_id`, immutable prompt version/content hash, received_at, binding validation result).
  - `PromptDeliveryAttempt` (`delivery_id`, `prompt_id`, state `pending|delivered|rejected|failed`, attempts, timestamps, sanitized error).
  - `ExecutionRoutingTuple` (immutable snapshot stored with task/session: project, connection, binding, agent, policy, prompt version, execution id).
  - `AppSettingRecord` (typed key/value, updated_at, updated_by).
- Planned migration v4 tables:
  - `chat_connection_profiles`
  - `project_agent_bindings` (with uniqueness constraint for active exclusive binding per project + connection; exact constraint design must be validated against spec §3.2)
  - `binding_audit_events` (or reuse `audit_events` with structured action/target and add binding history query index)
  - `prompt_envelopes`
  - `prompt_delivery_attempts`
  - `execution_routing_context` (or nullable columns on tasks/sessions — decide and document)
  - `app_settings`
  - Optional `agent_configs` (persisted enable/disable/config non-secret fields)

**Backend work:** Migration v4, repository/service read/write, validation (project/agent/connection references, no secrets stored), binding audit record writing, indexes and foreign keys. No selection/dispatch integration yet.

**Frontend work:** None.

**Security considerations:**
- No secret values in tables; store only secret references/env key names.
- Foreign keys link binding to existing project id; validate agent id format and known agents later.
- All writes validated server-side; audit actor/timestamp fields mandatory.
- Migration must be transactional, idempotent, and pass integrity/foreign-key checks.

**Automated tests:**
- Schema v4 migration idempotency and integrity/FK checks.
- Contract validation accepts valid and rejects invalid payloads.
- Binding uniqueness/conflict constraints.
- Secrets never accepted/stored by connection/profile validators.

**Acceptance criteria:**
- Schema version 4 with new tables and indexes; existing runtime tests updated and passing.
- Contracts compiled and typecheck clean.
- No dispatch behavior changed yet; all pre-existing tests still pass.

**Dependencies:** D0.

**Risks:** Schema design mistakes are costly; keep migration additive and documented. Reusing `audit_events` vs new history table must preserve existing audit queries.

---

## Phase D2 — Runtime routing enforcement (critical path)

**Objective:** Enforce project-isolated bindings server-side immediately before any prompt dispatch. Fail closed on missing, disabled, ambiguous, invalid, or mismatched binding. Never silently select another agent.

**Files / modules affected:**
- New service in `apps/local-runtime/src/routing/` (for example `routing-service.ts`), exported through `apps/local-runtime/src/index.ts`.
- `packages/agent-adapters/src/pipeline.ts` (pre-dispatch enforcement before agent selection/spawn; persist immutable routing tuple).
- `packages/agent-adapters/src/registry.ts` (exclude disabled agents; keep explicit-agent fail-closed behavior).
- `packages/autonomy/src/orchestrator.ts` (pass binding/connection/prompt identity where applicable; do not silently choose agent).
- `apps/mcp-server/src/server.ts` (bind MCP connection profile identity before `submit_task` acceptance; keep 9 tool names; validate route).
- `packages/autonomy/src/api-server.ts` (binding endpoints and enforcement error responses).
- `apps/local-runtime/src/orchestration/task-engine.ts` (store routing tuple at task creation/approval; reject mismatched retries/corrections).
- `apps/local-runtime/src/supervisor/process-supervisor.ts` (re-verify tuple/project ownership before spawn where appropriate).
- `apps/local-runtime/src/recovery/recovery-service.ts` (retain routing tuple; no route change on recovery).

**Required contracts and APIs (planned):**
- `RoutingService` methods:
  - `createBinding`, `listBindings`, `getBinding`, `updateBinding`, `setBindingEnabled`, `deleteBinding`, `listBindingHistory`.
  - `resolveEffectiveRoute(projectId, chatConnectionId)`.
  - `verifyDispatch(envelope)` returning allow or a typed deny reason.
- Typed deny codes: `BINDING_MISSING`, `BINDING_DISABLED`, `BINDING_PROJECT_MISMATCH`, `BINDING_CONNECTION_MISMATCH`, `BINDING_AGENT_MISMATCH`, `BINDING_AMBIGUOUS`, `AGENT_UNAVAILABLE`, `AGENT_DISABLED`, `POLICY_MANUAL_CONFIRM_REQUIRED`, `FALLBACK_NOT_AUTHORIZED`, `WORKING_DIR_MISMATCH`.
- Dashboard API endpoints (planned): `GET/POST /api/bindings`, `GET/PUT/DELETE /api/bindings/:bindingId`, `POST /api/bindings/:bindingId/enable|disable`, `GET /api/bindings/:bindingId/history`, `POST /api/bindings/effective-route`.
- Error responses include sanitized reason and audit event id.

**Backend work:**
- Implement all 7 pre-dispatch checks from spec §3.2:
  1. project authorized and active;
  2. connection profile configured and authenticated;
  3. binding exists, enabled, exact project + connection match;
  4. assigned agent available and permitted (and not disabled);
  5. working directory belongs to authorized project;
  6. envelope identifiers match binding;
  7. selected routing policy permits dispatch (exclusive automatic; manual-confirm requires explicit approval state).
- Reject before dispatch; write sanitized audit event; return clear reason.
- Prohibit fallback unless an exact fallback route is explicitly configured and approved; otherwise fail closed.
- Snapshot routing tuple on task/envelope/execution at creation; later binding edits must not alter queued/running executions.
- Reassignment of a running execution requires stop + recovery/re-dispatch with explicit authorization; block in-place mutation.
- Ensure null-agent tasks cannot auto-select an agent under exclusive routing.
- Keep MCP 9-tool registry; `submit_task` accepts an envelope/task with connection identity resolved from the MCP server's profile context.
- Add a documented migration/compatibility path for existing tasks/tests (no silent bypass).

**Frontend work:** None (API only). Do not ship routing UI until this phase is verified.

**Security considerations:**
- All checks server-side; UI is never trusted.
- Project A prompt must never pass through Project B route.
- Audit every block/allow and every binding change with actor and timestamp.
- Sanitize all reasons/details; never expose secrets or raw prompt content in logs.
- Concurrency: lock binding/task tuple atomically where needed; avoid TOCTOU between validation and spawn.

**Automated tests (new, required):**
`packages/autonomy/tests/dashboard-routing.test.ts` or `apps/local-runtime/tests/routing.test.ts` covering all 15 cases in `docs/DASHBOARD_ARCHITECTURE_AUDIT.md` §4.4:
- missing/disabled/mismatched/ambiguous binding blocked;
- Project A via Project B blocked;
- wrong agent blocked;
- agent unavailable/disabled blocked without fallback;
- explicit approved fallback allowed only when configured;
- binding edit during running/queued does not reroute;
- running reassignment requires stop + explicit re-dispatch;
- multiple projects separate agents isolated;
- shared agent across projects coordinated or blocked clearly;
- recovery preserves routing tuple;
- provenance retained and cross-project evidence rejected;
- binding CRUD confirmation/audit history.

**Acceptance criteria:**
- Any dispatch without a valid active binding fails closed, with audit entry and clear API error.
- All routing tests pass; existing security/tests still pass.
- No silent agent fallback/auto-selection on bound projects.
- No routing UI exists yet; backend behavior is demonstrable via API/tests.

**Dependencies:** D1.

**Risks:**
- Existing tests and workflows that pass `agentId` without binding will fail until fixtures/flow are updated; this is intentional fail-closed behavior and must be handled with explicit migration decisions, not a bypass.
- Connection identity for stdio MCP needs a clear local profile assignment; ambiguity must fail closed.
- Concurrency/TOCTOU between binding check and spawn must be handled atomically where possible.

---

## Phase D3 — Connection profile backend and diagnostics

**Objective:** Manage and diagnose real MCP/ChatGPT connection configurations without fabricating capabilities.

**Files / modules affected:**
- `apps/local-runtime/src/routing/` or new `connection-profiles` service.
- `packages/autonomy/src/api-server.ts` (connection endpoints).
- `apps/mcp-server/src/{config,cli,transports}.ts` (associate running MCP transport/profile identity; expose status through runtime when hosted together).
- `apps/dashboard/src/cli.ts` (profile wiring).
- Docs: `docs/MCP_CONNECTION_GUIDE.md` update later.

**Required contracts and APIs:**
- `GET/POST /api/connections`, `GET/PUT/DELETE /api/connections/:id`, `POST /api/connections/:id/test`, `POST /api/connections/:id/reconnect`, `GET /api/connections/:id/diagnostics`.
- Profile fields: transport (`stdio`, `loopback_http`, future `external_bridge`), endpoint, auth mode, enabled, last test time/result, last successful communication.

**Backend work:** CRUD with validation; honest connection test (only real checks: loopback bind/reachability, token presence/validity where applicable, MCP request handshake if supported); last-success tracking; redacted diagnostics from audit/events; explicit capability description for each profile.

**Frontend work:** None (API only; UI in D10).

**Security considerations:**
- Loopback only by default; non-loopback refused unless D0 decision approves secure remote transport.
- Never claim connection to an arbitrary ChatGPT browser tab/conversation.
- Secrets masked; token never returned; diagnostics sanitized.
- Auth required on all profile endpoints; changes audited.

**Automated tests:** Profile CRUD validation; secret masking; test reports failure when unreachable; loopback enforcement; diagnostics redaction; unauthorized access denied.

**Acceptance criteria:** Profiles persist and are queryable; connection tests reflect real checks; no fabricated status; no fake ChatGPT tab capability; API tests pass.

**Dependencies:** D1.

**Risks:** Real ChatGPT desktop/cloud connectivity cannot be verified in this environment; mark “configured/local-only, external session unverified”. Transport profile identity must align with D2 routing.

---

## Phase D4 — AI Agent Manager backend

**Objective:** Persist and control agent availability/configuration with server-side enforcement.

**Files / modules affected:**
- `packages/agent-adapters/src/registry.ts` (disabled set persisted via runtime service; probe refresh; availability/test actions).
- New agent config persistence service using `agent_configs` (D1).
- `packages/autonomy/src/api-server.ts` (agent endpoints).
- `apps/dashboard/src/cli.ts` / `apps/mcp-server/src/cli.ts` (load persisted config; probe on start).

**Required contracts and APIs:**
- `GET /api/agents` enriched with enabled, busy, version, health/error, last probe, active execution count.
- `POST /api/agents/:agentId/probe` (test availability), `PUT /api/agents/:agentId/config` (validate binary path/capabilities), `POST /api/agents/:agentId/enable|disable`.
- `GET /api/agents/:agentId/history` from `agent_execution_sessions`.

**Backend work:** Persist enable/disable and validated non-secret config; exclude disabled agents from `selectAgent`/`listAvailable`; expose test/probe action; expose execution history and sanitized health; support custom compatible local agent registration only if approved by D0 (otherwise leave explicit `NOT_IMPLEMENTED`).

**Frontend work:** None (API only; UI in D10).

**Security considerations:** Availability status only from real probe; never fake installed/connected; env key presence only (never value); disabled enforcement server-side; config path validation; audit changes.

**Automated tests:** Disabled agent excluded and dispatch fails closed; probe refresh updates state; missing binary -> unavailable; config validation; history endpoint; no secret exposure.

**Acceptance criteria:** Agent state/config persists; enable/disable enforced in dispatch; tests pass; real CLIs still reported unverified if absent.

**Dependencies:** D1, D3 (connection not strictly needed for agent config but needed for routing UI flows).

**Risks:** Persisted binary path could be pointed at untrusted executable; reuse command policy canonical-path/SHA rules. Custom agent support scope may expand; keep behind explicit decision.

---

## Phase D5 — Execution monitor, control, event/SSE and recovery backend

**Objective:** Provide scoped execution visibility and controls, real-time updates, stalled detection, and recovery center APIs.

**Files / modules affected:**
- `apps/local-runtime/src/supervisor/process-supervisor.ts` (session listing already exists; add control state checks/heartbeat).
- `apps/local-runtime/src/events/event-bus.ts` (event query pagination; live subscribe already exists).
- New `packages/autonomy/src/event-stream.ts` or API-server SSE support.
- `packages/autonomy/src/api-server.ts` (executions, events, stream, controls).
- `packages/autonomy/src/orchestrator.ts` (task-level control where supported).
- `apps/local-runtime/src/recovery/recovery-service.ts` (recovery history/resume eligibility).

**Required contracts and APIs:**
- `GET /api/executions`, `GET /api/executions/:executionId`, `GET /api/executions/:executionId/logs` (sanitized), `POST /api/executions/:executionId/stop`.
- `GET /api/events` (pagination/filter by project/task/type) and `GET /api/events/stream` (SSE: hello/heartbeat/runtime events; auth; sanitized; max clients).
- Task-level control endpoints scoped to project: cancel/pause/resume only where supported by state machine; stop-all-agents scoped to active executions.
- Recovery endpoints: `GET /api/recovery/report`, `GET /api/recovery/history`, `POST /api/recovery/evaluate` (resume eligibility), resume outcome reporting.
- Stalled detection: elapsed/heartbeat threshold emits `task.stalled` style event/notification once per execution (new event type if needed).

**Backend work:** Expose sessions/executions with project ownership; wire `terminateTask` to scoped stop; enforce that stop affects only selected execution; stream events over SSE; implement stalled detection; record recovery history/resume eligibility; preserve routing tuple on recovery; handle agent crash/process-exit/API-limit/network events where detectably available (honest classification).

**Frontend work:** None (UI in D10).

**Security considerations:** Auth and project-scope check on every control/stream; sanitize streamed details; limit clients/frame size; audit control actions; no cross-project process impact; never auto-complete on recovery; never reroute on recovery.

**Automated tests:** Stop affects only selected execution; other project process continues; SSE requires auth and sanitizes output; stalled detection fires once; timeout/crash event mapping; cancel/stop state consistency; recovery eligibility; recovery report idempotency; audit entries.

**Acceptance criteria:** Execution/session API and SSE work with auth; control operations are project/execution-scoped; stalled/crash/timeout alerts generated once; recovery center backend endpoints return real data; tests pass.

**Dependencies:** D2, D4.

**Risks:** Windows process-tree termination still uses direct-child/taskkill strategy; long-running SSE resource limits; avoid leaking raw stdout.

---

## Phase D6 — Prompt Relay Center backend

**Objective:** Accept/transport ChatGPT-authored prompt envelopes with binding validation and delivery state.

**Files / modules affected:**
- New `packages/autonomy/src/prompt-relay.ts` (envelope intake, validation result, delivery queue/state/retry) using routing service from D2.
- `apps/mcp-server/src/server.ts` (`submit_task` path creates envelope using connection profile identity; 9 tool names unchanged).
- `packages/autonomy/src/api-server.ts` (relay endpoints).
- `packages/autonomy/src/orchestrator.ts` / pipeline (consume envelope prompt instead of only task-built prompt where authorized).

**Required contracts and APIs:**
- `GET /api/prompts/envelopes`, `GET /api/prompts/envelopes/:promptId`, `POST /api/prompts/envelopes` (if external transport needs intake), `POST /api/prompts/envelopes/:promptId/retry` (eligible failed only), `GET /api/prompts/deliveries`.
- Envelope states: `pending`, `delivered`, `rejected`, `failed`; binding validation result with typed reason; timestamps/attempts.
- Identifiers: project_id, chat_connection_id, agent_id, binding_id, task_id, execution_id, prompt_id/version.

**Backend work:** Validate tuple before dispatch via D2 routing service; reject mismatch before dispatch and record sanitized reason/audit; queue eligible envelopes; record delivery attempts/state machine; retry only eligible failures idempotently; expose sanitized preview and history; ensure the relay does not generate ChatGPT planning prompts (only transport/store).

**Frontend work:** None (UI in D10).

**Security considerations:** Sanitized preview; reject before dispatch; auth; no prompt contents in logs beyond safe preview; no automatic injection into ChatGPT.

**Automated tests:** Mismatched tuple rejected before dispatch; delivery state transitions; retry eligibility/idempotency; Project A envelope cannot use Project B route; history order; sanitized preview; no duplicate dispatch.

**Acceptance criteria:** Envelope/delivery APIs persist and enforce binding; MCP `submit_task` path produces valid route-identified envelope; tests pass.

**Dependencies:** D2, D3.

**Risks:** MCP `submit_task` contract currently takes task fields, not full prompt text; adding prompt content may require a versioned decision; keep MCP tool names stable and preserve existing input compatibility.

---

## Phase D7 — Response & Report Center backend with provenance

**Objective:** Provide structured, searchable, provenance-preserving execution reports and evidence retrieval, including return-to-ChatGPT status, without claiming success from agent text.

**Files / modules affected:**
- `apps/local-runtime/src/orchestration/task-engine.ts` / contracts for any missing report fields (build results, created/modified/deleted manifest via git status, execution summary).
- `apps/local-runtime/src/execution/diff-collector.ts` (git status capture if added).
- `packages/autonomy/src/review.ts`, `packages/agent-adapters/src/pipeline.ts` (persist adapter summary, prompt version used, execution id, routing tuple in evidence/report).
- `apps/dashboard/src/cli.ts` / `apps/mcp-server/src/cli.ts` (configure a real verificationRunner or explicitly surface “tests not collected”).
- `packages/autonomy/src/api-server.ts` (reports endpoints).

**Required contracts and APIs:**
- `GET /api/reports` (search/filter by project/task/status/date), `GET /api/reports/:taskId` (full provenance), `GET /api/reports/:taskId/compare?with=:otherTaskId`, `GET /api/reports/:taskId/export` (sanitized JSON/Markdown).
- Report fields: project id/name, task id/title, mode, agent id/name, connection/binding ids, prompt version/id, execution id, start/finish/duration, status, exit code, files created/modified/deleted, git diff, git status, build results, test results (including skipped), sanitized stdout/stderr, errors, review decisions (local/external), remaining issues, evidence hashes, return-to-ChatGPT status (pending external review/tool retrieval).
- Return-to-ChatGPT status: derived from pending external review/tool-call state; no claim of conversation message delivery.

**Backend work:** Query/search/filter/export; provenance linkage from D1/D2/D6; persist summary/build results/git status where available; history comparison; ensure reports never attach across projects; distinguish agent-reported success vs verified evidence vs external review.

**Frontend work:** None (UI in D10).

**Security considerations:** Sanitized export; secrets redacted; project ownership validation on every report endpoint; evidence hash checks remain; no cross-project report attachment.

**Automated tests:** Provenance retained end-to-end; cross-project evidence/report rejected; search/filter; compare; export sanitization; return-to-ChatGPT status reflects pending review; agent text alone never completes; tests_pass evidence handling when no verification runner is configured (must report unavailable, not pass).

**Acceptance criteria:** Reports are searchable and provenance-complete; existing completion gate unchanged; export sanitized; tests pass.

**Dependencies:** D2, D6.

**Risks:** Adding contracts fields affects existing Zod schemas/tests; preserve backward compatibility; verificationRunner must remain policy-safe (approved commands only, working-dir scoped).

---

## Phase D8 — Notification hardening and secure credential integration

**Objective:** Complete independent channel behavior, message content, reliability events, and credential handling.

**Files / modules affected:**
- `packages/autonomy/src/notifications.ts` (new event subscriptions/mappings, volume mapping, message fields, test/validation).
- `packages/autonomy/src/orchestrator.ts` / recovery / event bus hooks.
- `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts` (wire or replace; remove weak XOR fallback or make fail-closed; export through index if used).
- `apps/dashboard/src/cli.ts` (credential provider wiring).
- `packages/autonomy/src/api-server.ts` (notification endpoints/validation).
- `.env.example` (document remaining env vars; no secrets).

**Required contracts and APIs:**
- Notification settings API supports volume `0–100%` (contract decision: API unit documented; UI converts), event preferences, sound selection where supported.
- `POST /api/notifications/telegram/test` (validates configured token/chat; returns honest result without exposing token).
- Delivery history filters; credentials status endpoint (configured yes/no, never value).

**Backend work:**
- Wire runtime events: `recovery_initiated` -> `recovery`; stalled -> `stalled_execution`; task failure kind `agent_crash` -> crash alert; runtime failure; API/rate-limit/network failure (honest classification); ensure failed task never sends success.
- Enrich task completion message: project name, task name, status, review status, testing status (or “not collected”), remaining requested tasks, report reference when safely available.
- Ensure idempotent dedupe across retries/channels; test each channel independently.
- Secure Telegram credential: use OS credential store on Windows (keytar/DPAPI) or keep env-only; never XOR; never log/store plaintext; document DPAPI verification requirement.
- Default Windows sound/toast transports remain, with honest failure when not win32.

**Frontend work:** None (UI in D10).

**Security considerations:** Secrets never returned/logged/committed; no insecure fallback; channel independence backend-enforced; credential-store operations report failure accurately; audit settings changes.

**Automated tests:** Channel independence matrix (all 8 combinations); failed-never-success explicit test; dedupe; idempotent retry; volume 0/100 clamping; recovery/stalled/crash notifications once; message content fields; Telegram token never in API/DB/log; credential store success/failure metadata (fake keytar injection).

**Acceptance criteria:** All channel settings independent; required events wired; completion message fields present; credential handling secure and tested; tests pass; real Windows/Telegram still marked unverified if not executed.

**Dependencies:** D4, D5.

**Risks:** Real toast/sound/Telegram delivery cannot be proven without live environment; avoid claiming verified. Keytar native dependency may need rebuild/packaging verification.

---

## Phase D9 — Security & Permissions Center and System Settings backend

**Objective:** Expose audit/security visibility and validated, audited configuration, and harden Dashboard API authentication.

**Files / modules affected:**
- `packages/autonomy/src/api-server.ts` (session/CSRF/rate-limit/CSP; settings/audit/security APIs).
- New `packages/autonomy/src/settings-service.ts` or runtime settings repository.
- `apps/local-runtime/src/database/database.ts` (backup helper via `VACUUM INTO` if approved).
- `apps/local-runtime/src/events/audit-log.ts` (query pagination).
- `apps/dashboard/src/cli.ts` (wiring; session secret handling; backup dir config).

**Required contracts and APIs:**
- Auth hardening: in-memory HttpOnly `relay_session` cookie (SameSite=Strict), `POST/GET/DELETE /api/session`, per-session CSRF token for mutating requests, required custom request header (`x-relay-request`), strict JSON content type, per-IP rate limit (stricter login), Host + loopback Origin validation, CSP without `'unsafe-inline'` using external JS/CSS files.
- `GET /api/audit` (paginated/filter, read-only), `GET /api/security/overview` (auth/project/credential/agent/approval status), `GET /api/security/events`.
- Project controls: `POST /api/projects/:projectId/revoke` / suspend (using existing authorization service), list permissions.
- Settings APIs: `GET/PUT /api/settings` (typed, validated, audited; secrets masked/references only), `GET /api/system/info` (app/contracts version, runtime state, diagnostics without secrets), `POST /api/system/backup` (validated path/target, `VACUUM INTO`, audit) or backup-destination setting.

**Backend work:** Implement auth/session/CSRF/rate-limit/CSP changes and route migration; audit log query API; security overview/alerts; project revoke; validated settings persistence with audit; backup helper; update placeholder/update settings only as honest “not supported” or version display — no fake auto-update.

**Frontend work:** None (UI in D10) except external asset paths prepared.

**Security considerations:** No token in browser localStorage; HttpOnly cookie; CSRF; rate limits; strict CSP; no public bind; remote access decision from D0; secrets masked; audit all config changes; backup path must not allow traversal or arbitrary overwrite (server-side validation, explicit confirmation); preserve existing API behavior or version it for compatibility.

**Automated tests:** Session cookie flags/CSRF rejection; rate-limit 429; strict CSP header; no localStorage mention in served HTML; audit listing auth/pagination; project revoke blocks dispatch; settings validation/audit/masking; backup creates valid DB copy outside authorized-project restrictions; diagnostics sanitized.

**Acceptance criteria:** Dashboard API security hardened and tested; audit/security/settings APIs available; every write validated/audited; non-loopback still refused; no secrets exposed.

**Dependencies:** D3, D4, D8.

**Risks:** Changing auth breaks existing clients/tests (MCP server and autonomy tests use Bearer); support Bearer for programmatic clients while adding browser session path, or version endpoints; keep backward compatibility for documented clients with tests. Backup path must be sensible on Windows. Do not promise remote TLS mode unless implemented.

---

## Phase D10 — Dashboard UI shell and 12 sections

**Objective:** Replace the single flat Dashboard page with the specified 12-section desktop-first interface wired to real backend APIs.

**Files / modules affected:**
- `packages/autonomy/public/index.html` (shell), new external `public/app.js`, `public/styles.css` (no inline scripts/styles).
- `packages/autonomy/src/api-server.ts` (static asset serving with strict CSP).
- Possibly split UI files per section/module while keeping zero new runtime dependencies (vanilla JS) unless D0 decides otherwise.

**Required contracts and APIs:** Consumes all APIs from D2–D9. No new backend logic beyond presentation helpers.

**Backend work:** Serve static assets with correct content types/security headers; ensure no-cache for API and safe caching for assets; auth/session integration with UI.

**Frontend work:**
- Persistent sidebar/nav with all 12 sections: Overview, Connection Center, AI Agent Manager, Agent Routing & Binding, Prompt Relay Center, Execution Monitor, Response & Report Center, Execution Control, Recovery & Event Center, Notification Center, Security & Permissions, System Settings.
- Topbar with project selector, runtime/connection indicator, notification center entry, settings entry; disconnect/auth screen; loading/empty/unavailable/error/disconnected states.
- Dark theme with cyan `#35DCFF` accent, purple secondary, green/red/yellow status colors; accessible labels and keyboard navigation; responsive layout for Edge app window.
- Real controls only: every button invokes a backend endpoint; no decorative controls; no fabricated metrics; unavailable data explicitly labelled.
- Search/filter for executions, reports, events, bindings; confirmation dialogs for destructive/scope-changing actions; effective route display before dispatch; binding conflict display; audit/history views; volume 0–100% display; secret masking.
- SSE connection with reconnect backoff; on reconnect refetch authoritative state.
- Never store credentials/tokens in localStorage; use HttpOnly session + CSRF header.

**Security considerations:** XSS-safe rendering (escape all runtime text; no innerHTML with unsanitized values); strict CSP (external assets); CSRF header on mutations; no secrets in DOM/localStorage/logs; confirm actions; show real deny reasons.

**Automated tests:** Backend/API integration tests already cover behavior; add UI tests only if framework decided in D0 (otherwise a documented manual UI verification checklist with screenshots and observed results). Security header/asset tests; no-inline-script assertion; static `node --check` for JS.

**Acceptance criteria:**
- All 12 sections present and wired to real operations; no placeholder-as-functional controls.
- Loading/empty/unavailable/error/disconnected states exist and are exercised.
- UI verified visually on Windows (manual checklist with actual evidence); accessibility/keyboard checks documented.
- No secret stored in browser; CSP strict; API/UI integration verified.

**Dependencies:** D2–D9.

**Risks:** Large UI scope; UI must not mask missing backend behavior; manual visual verification requires an interactive Windows session; avoid scope creep into prompt authoring or planning UI.

---

## Phase D11 — Windows integration, acceptance verification, documentation

**Objective:** Verify the complete Dashboard and routing behavior on Windows, improve desktop launcher, and produce honest documentation and acceptance evidence.

**Files / modules affected:**
- `apps/desktop/RelayDesktop.ps1` (generate random `RELAY_API_TOKEN`, print/share local session, wait for `/health`, open Edge app window; no token in browser storage; optional `-NoBrowser`).
- `apps/dashboard` CLI/env wiring (backup dir, session settings, profile config).
- Docs: `docs/DASHBOARD_ARCHITECTURE.md`, `docs/DASHBOARD_USER_GUIDE.md`, `docs/DASHBOARD_SECURITY.md`, `docs/DASHBOARD_IMPLEMENTATION_REPORT.md`, `docs/DASHBOARD_COMPLETION_REPORT.md` (or equivalent), plus update `docs/DASHBOARD_REQUIREMENT_TRACEABILITY.md` statuses, `README.md`, `docs/WINDOWS_COMPATIBILITY.md`, `docs/SECURITY_MODEL.md`, `docs/TECHNICAL_DECISIONS.md`.
- Windows installer/signing remains a separate later phase unless explicitly scoped; do not claim complete.

**Required contracts and APIs:** None new; final acceptance matrix.

**Backend work:** Any fixes found by acceptance testing only.

**Frontend work:** Any fixes found by visual/manual verification only.

**Security considerations:** Verify secrets never in logs/DB/UI; verify session/CSRF/rate-limit/CSP; verify loopback-only default; verify project revoke and approval flow; verify no cross-project routing.

**Automated tests / verification:**
- Run full workspace typecheck, build, all tests, lint, format checks; record actual outputs and exit codes.
- Routing acceptance tests from spec §6: wrong-agent, cross-project isolation, concurrent agents, agent unavailability, binding changes during execution, recovery identity preservation, independent notification channels, duplicate prevention, security/audit/settings.
- Manual Windows checklist: toast/sound channels (if approved to run), Telegram with real test bot (if credentials supplied), Edge app window, project authorize/revoke, orchestrator modes, approval, reports/export, audit view, 12-section navigation and states.
- Real CLI/ChatGPT verification only when installed/connected; otherwise record `NOT VERIFIED` honestly.
- PowerShell syntax check for `RelayDesktop.ps1` (for example parser-only, not launching GUI).

**Acceptance criteria:**
- Every spec §6 acceptance criterion has an explicit verified pass/fail/unverified status linked to the traceability matrix.
- All required docs updated with real command outputs, limitations, and git status.
- No fabricated capability claims; Windows packaging claimed only if actually built and verified.

**Dependencies:** D0–D10.

**Risks:** External dependencies (real agent CLIs, real ChatGPT session, Telegram credentials, signing certificate, interactive desktop) may prevent full verification; document honestly and do not claim completion for unverified items.

---

## 3. Implementation-dependency summary

```text
D0 (baseline/decisions/CI)
 |
 v
D1 (contracts + schema v4)
 |
 +--> D3 (connection profiles) ------------------------+
 |                                                     |
 +--> D2 (routing enforcement, critical) <-------------+
 |       |                                             |
 |       +--> D6 (prompt relay) ----+                  |
 |       |                          |                  |
 |       +--> D7 (reports/provenance)                  |
 |       |                                             |
 |       +--> D5 (execution monitor/control) <--- D4 (agent manager)
 |       |           |                                 |
 |       |           v                                 |
 |       |         D8 (notifications/credentials) ----+
 |       |                                             |
 |       +--> D9 (security/settings) ------------------+
 |                                                     |
 +-----------------------------------------------------+--> D10 (12-section UI)
                                                            |
                                                            v
                                                          D11 (Windows acceptance/docs)
```

Critical ordering rule: **D2 (runtime routing enforcement) must be `DONE_VERIFIED` before D10 routing/binding UI is built, and before any Dashboard route relies on ChatGPT/local runtime connection selection.**

---

## 4. Open decisions required before D1 coding

| ID | Decision | Default recommendation |
| --- | --- | --- |
| `DEC-01` | Package manager | Keep pnpm (`pnpm-lock.yaml`, root scripts); fix docs. |
| `DEC-02` | Dashboard UI stack | Keep existing zero-dependency vanilla HTML/JS + node:http API for the spec sections; fix docs that claim React/Vite. |
| `DEC-03` | Desktop app technology | Keep PowerShell/Edge launcher as current desktop surface; Electron remains separate future decision. |
| `DEC-04` | MCP tool registry | Keep 9 canonical tools; expose new Dashboard/connection/binding flows on authenticated runtime API; add MCP only as versioned change if explicitly approved. |
| `DEC-05` | MCP connection identity | One persisted connection profile per MCP server process/transport, identified by stable profile id; stdio uses a local profile; do not infer ChatGPT browser identity. |
| `DEC-06` | Remote Dashboard access | Keep loopback-only refusal until explicit secure transport/auth design is approved; do not claim remote TLS support. |
| `DEC-07` | Telegram credential storage | Wire keytar/DPAPI-backed store with explicit failure reporting, or stay env-only; remove/never use weak XOR fallback. |
| `DEC-08` | Existing tasks/tests under exclusive binding | Add explicit binding fixtures/migration flow; no silent auto-selection bypass. |
| `DEC-09` | Verification runner in production CLI | Add approved, policy-safe verification runner configuration or report “tests not collected” honestly; do not fabricate test evidence. |
| `DEC-10` | Windows test fixtures | Fix POSIX-shebang fixtures to cross-platform invocation without changing assertions. |

---

## 5. Not in scope for this roadmap

- Rewriting the Local Runtime or replacing `node:sqlite` without a documented decision.
- Building a second planning/prompt-generation/review engine inside Relay.
- Removing existing autonomy modules or documentation.
- Introducing cloud deployment or public exposure of the local runtime.
- Claiming Electron, signed Windows installer, real ChatGPT background injection, or real agent CLI verification before actual evidence exists.
- Commit, push, merge, PR, or deployment.
