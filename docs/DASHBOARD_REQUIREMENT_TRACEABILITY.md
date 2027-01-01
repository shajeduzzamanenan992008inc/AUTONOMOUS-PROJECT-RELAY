# Dashboard Requirement Traceability Matrix

**Specification:** `Plan/Dashboard & Agent Routing Specification.md` (324 lines, untracked at audit time)
**Audit:** `docs/DASHBOARD_ARCHITECTURE_AUDIT.md`
**Roadmap:** `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md`
**Baseline:** branch `main`, HEAD `ee44279` (`Phase 1`)
**Date:** 2027-01-01

---

## 0. How to read this matrix

- Every requirement in the specification is mapped to: existing implementation, source file(s), missing implementation, planned phase, verification test, and current status.
- Status labels: `NOT_IMPLEMENTED`, `PARTIAL`, `IMPLEMENTED_NOT_VERIFIED`, `IMPLEMENTED_VERIFIED`. No Dashboard requirement is complete; none of the 12 sections is complete.
- “Existing test” references a test executed in this audit with its actual result. “Planned test” means the test is **NOT WRITTEN** yet.
- “Source file” lists the closest existing code, even when the requirement is not implemented; where no code exists, “none” is stated.
- Planned phases are defined in `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md` (D0–D11).

### Planned verification test files (NOT WRITTEN unless marked existing)

| Test ID | Planned file | Purpose |
| --- | --- | --- |
| `T-ROUTE` | `packages/autonomy/tests/dashboard-routing.test.ts` or `apps/local-runtime/tests/routing.test.ts` | Binding CRUD, pre-dispatch fail-closed, wrong-agent, cross-project, fallback, binding change during execution, recovery identity |
| `T-CONN` | `packages/autonomy/tests/dashboard-connections.test.ts` | Connection profiles, test/reconnect honesty, masking, loopback refusal |
| `T-AGENT` | `packages/autonomy/tests/dashboard-agents.test.ts` | Enable/disable enforcement, probe refresh, config validation |
| `T-EXEC` | `packages/autonomy/tests/dashboard-execution.test.ts` | Execution API, scoped controls, SSE auth/sanitization, stalled detection |
| `T-RELAY` | `packages/autonomy/tests/dashboard-prompt-relay.test.ts` | Envelope validation/delivery/retry/history |
| `T-REPORT` | `packages/autonomy/tests/dashboard-reports.test.ts` | Provenance, search, compare, export, return-to-ChatGPT status |
| `T-NOTIF` | `packages/autonomy/tests/notifications-hardening.test.ts` | Channel matrix, event wiring, message content, credentials |
| `T-SEC` | `packages/autonomy/tests/dashboard-security.test.ts` | Session/CSRF/rate-limit/CSP, audit, settings, backup |
| `T-UI` | Manual Windows checklist + any approved UI test | 12-section UI, states, controls, accessibility, visual verification |
| `MIG-v4` | `apps/local-runtime/tests/local-runtime.test.ts` (extend) | Schema v4 migration, FK/integrity, constraints |

---

## 1. Section 2.1 — Overview

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `OV-01` | Runtime online/offline/starting/stopped state | Runtime lifecycle state exposed via `/health` and `/api/overview`; UI shows state pill | `apps/local-runtime/src/runtime.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html` | Explicit online/offline/starting/stopped mapping and unavailable state handling; no WebSocket/SSE status | D10 | Existing API smoke (autonomy test) + T-UI | PARTIAL |
| `OV-02` | MCP server and ChatGPT connection health | `/health` only; MCP server is separate process with env config | `apps/mcp-server/src/{config,transports}.ts`, `packages/autonomy/src/api-server.ts` | MCP status/endpoint, connection profile health, last success, ChatGPT capability status | D3, D10 | T-CONN | NOT_IMPLEMENTED |
| `OV-03` | Connected and available coding agents | `GET /api/agents` returns probed agent info; overview includes agents array; UI table | `packages/agent-adapters/src/registry.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html` | Distinction of connected/available/busy/disabled; persisted state; real CLI verification | D4, D10 | T-AGENT; existing agent tests fail on Windows fixture | PARTIAL |
| `OV-04` | Active/queued/completed/failed/blocked executions | Tasks and statuses persisted; `listTasks`; statuses include queued/failed/blocked; UI tasks table | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/api-server.ts` | Aggregate counts endpoint/UI; blocked count semantics | D5, D10 | T-EXEC | PARTIAL |
| `OV-05` | Current execution and delivery/execution state | Orchestrator state has `activeTaskId` and `phase`; task detail has events | `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/api-server.ts` | Current execution object, prompt delivery state, routing tuple, structured UI | D2, D5, D6, D10 | T-EXEC, T-RELAY | PARTIAL |
| `OV-06` | Recent system events and alerts | Events stored in `execution_events`; task detail returns latest 200 task events | `apps/local-runtime/src/events/event-bus.ts`, `packages/autonomy/src/api-server.ts` | System-wide recent events API, alerts (crash/stalled/security), overview rendering | D5, D10 | T-EXEC | PARTIAL |
| `OV-07` | Resource and health indicators where available | Runtime lifecycle and schema version only | `apps/local-runtime/src/runtime.ts` | Memory/CPU/queue/process health indicators with honest unavailable markers | D5, D10 | T-EXEC + T-UI | NOT_IMPLEMENTED |
| `OV-08` | All metrics from persisted state or live checks; no illustrative values | Existing overview reads DB/registry; UI displays live data only | `packages/autonomy/src/api-server.ts` | Explicit “not available” markers for unmeasured metrics; tests enforcing no fabricated values | D10 | T-UI + API tests | PARTIAL |

---

## 2. Section 2.2 — Connection Center

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `CC-01` | Configured ChatGPT/MCP connection profiles | None; only env config for MCP server process | none (env only: `apps/mcp-server/src/config.ts`) | `chat_connection_profiles` table, CRUD API/UI, profile semantics | D1, D3, D10 | T-CONN | NOT_IMPLEMENTED |
| `CC-02` | MCP server status and endpoint information | MCP CLI logs endpoint on startup; dashboard `/health` is runtime-only | `apps/mcp-server/src/cli.ts`, `apps/mcp-server/src/transports.ts` | Shared runtime/API status for MCP transport, endpoint, auth mode | D3, D5 | T-CONN | PARTIAL |
| `CC-03` | Local runtime status | `/health` and `/api/overview` return runtime lifecycle state/schema version | `packages/autonomy/src/api-server.ts` | UI connection center presentation | D10 | Existing API test + T-UI | PARTIAL |
| `CC-04` | Authentication and authorization status | Bearer auth enforced; Origin/loopback checks; MCP optional bearer token | `packages/autonomy/src/api-server.ts`, `apps/mcp-server/src/transports.ts` | Status endpoint/UI showing auth mode/configured (no secrets) | D3, D9, D10 | T-SEC, T-CONN | PARTIAL |
| `CC-05` | Connection health and last successful communication | None | none | Health state, last success timestamp, failure reason | D3 | T-CONN | NOT_IMPLEMENTED |
| `CC-06` | Test connection and reconnect actions | None | none | Real test endpoint and reconnect behavior | D3, D10 | T-CONN | NOT_IMPLEMENTED |
| `CC-07` | Connection diagnostics and sanitized logs | Audit/events exist in DB; no API/UI for logs/diagnostics | `apps/local-runtime/src/events/{audit-log,event-bus}.ts` | Diagnostics endpoint, sanitized log viewer, filters | D3, D10 | T-CONN | NOT_IMPLEMENTED |
| `CC-08` | No claim to bind arbitrary ChatGPT browser tab/conversation | No such claim in existing UI; docs state localhost/cloud limitation | `docs/MCP_CONNECTION_GUIDE.md`, `ARCHITECTURE.md` | Enforce in Connection Center copy/behavior; test no fake capability | D3, D10 | T-CONN + T-UI | PARTIAL |

---

## 3. Section 2.3 — AI Agent Manager

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `AM-01` | Claude Code, OpenAI Codex CLI, Gemini CLI adapters | Real adapter classes, probes, command templates, pipeline integration | `packages/agent-adapters/src/{claude-code-adapter,codex-adapter,gemini-cli-adapter,base-cli-adapter}.ts` | Real CLI execution verification (not installed/unverified on this host) | D4, D11 | Existing adapter tests fail on Windows shebang fixtures; real CLI verification pending | PARTIAL |
| `AM-02` | Custom compatible local agents | No custom adapter registration | none | Custom agent registration/config if approved in D0 | D4 (conditional) | T-AGENT | NOT_IMPLEMENTED |
| `AM-03` | Installed/discovered/available status per agent | `probeAll` sets statuses; `listAsAgentInfo` maps to `probed`/`not_installed`/`error`; busy is in-memory | `packages/agent-adapters/src/registry.ts`, `packages/agent-adapters/src/types.ts` | Preserve distinct statuses/auth status/busy in API/UI; disabled state | D4, D10 | Existing probe tests (fail on Windows fixture); T-AGENT | PARTIAL |
| `AM-04` | Executable path and version | Probe result has executablePath/version; `AgentInfo` exposes binaryPath and capabilities.version | `packages/agent-adapters/src/{registry,base-cli-adapter,types}.ts` | Surface version explicitly in UI/API | D4, D10 | T-AGENT | PARTIAL |
| `AM-05` | Configuration and permitted capabilities | Capabilities computed/read from probe; env binary overrides only | `packages/agent-adapters/src/{types,registry}.ts`, `.env.example` | Persisted config editing, validation, capabilities display | D4, D10 | T-AGENT | PARTIAL |
| `AM-06` | Enable/disable state | None; all registered agents selectable if available | `packages/agent-adapters/src/registry.ts` | Persisted enable/disable and exclusion from selection/dispatch | D1, D4 | T-AGENT + T-ROUTE | NOT_IMPLEMENTED |
| `AM-07` | Test availability/connection action | `probeAll` exists but only run at startup/tests; no API action | `packages/agent-adapters/src/registry.ts`, `packages/autonomy/src/api-server.ts` | API endpoint + UI action for targeted probe/test | D4, D10 | T-AGENT | PARTIAL |
| `AM-08` | Active executions and recent execution history | Sessions table stores history; no API/UI; `registry` busy in memory | `apps/local-runtime/src/supervisor/process-supervisor.ts` | Agent execution list/history API/UI | D4, D5, D10 | T-AGENT, T-EXEC | PARTIAL |
| `AM-09` | Sanitized health and error information | Probe reason exists; errors sanitized in adapters | `packages/agent-adapters/src/base-cli-adapter.ts` | Health/error panel API/UI; redacted detail | D4, D10 | T-AGENT | PARTIAL |
| `AM-10` | Do not imply installed/connected until verified | Probe verifies executable and version; real CLIs report unavailable | `packages/agent-adapters/src/{base-cli-adapter,types}.ts` | Keep honest states in all new UI/API | D4, D10 | Existing probe code + T-UI | PARTIAL |

---

## 4. Section 2.4 — Agent Routing & Binding

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RB-01` | Create/inspect/edit/enable/disable/remove binding | None | none | Binding service, schema, API, UI | D1, D2, D10 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-02` | Select project, connection profile, assigned agent | None; task has projectId/agentId only | `apps/local-runtime/src/orchestration/task-engine.ts` | Connection profile selection and binding relations | D1–D3, D10 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-03` | Exclusive or manual-confirmation routing policy | None | none | Policy enum and enforcement | D1, D2 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-04` | Display binding conflicts and unavailable targets | None | none | Conflict detection/display API/UI | D2, D10 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-05` | Binding history and audit events | Audit log table exists; no binding events | `apps/local-runtime/src/events/audit-log.ts` | Binding audit/history endpoint/UI | D1, D2, D10 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-06` | Explicit confirmation for material binding changes | None | none | Confirmation flow (API/UI) for material changes | D2, D10 | T-ROUTE + T-UI | NOT_IMPLEMENTED |
| `RB-07` | Show effective route before dispatch | None | none | Effective-route resolution endpoint/UI | D2, D10 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-08` | Default exclusive binding; block missing/disabled/ambiguous/invalid binding; never silently select another agent | Partial fail-closed only for explicit preferred agent; null agent auto-selects first available agent; no binding concept | `packages/agent-adapters/src/{pipeline,registry}.ts` | Full binding enforcement; fail closed for all invalid cases | D2 | T-ROUTE | PARTIAL (unsafe gap) |
| `RB-09` | Different agents per project; multiple agents concurrently across projects | Tasks are project-scoped; supervisor allows concurrency per project (cap 1 each); registry busy blocks same agent globally | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `packages/agent-adapters/src/registry.ts` | Project-scoped route/queue and concurrency verification; explicit multi-project orchestration | D2, D5 | T-ROUTE, T-EXEC | PARTIAL |
| `RB-10` | Reuse one agent across projects only with context isolation, distinct identity, authorized working dir, safe workspace/process coordination | Working dir/project ownership verified; same agent cannot run concurrently due to global busy flag; no worktrees | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/authorization/project-authorization.ts` | Shared-agent concurrency coordination and workspace isolation policy | D2, D5 | T-ROUTE | PARTIAL |
| `RB-11` | Binding changes must not silently reroute running/queued executions | No bindings; task.agentId persisted; orchestrator preferred agent stored in checkpoint; no reassignment API | `packages/autonomy/src/orchestrator.ts` | Immutable routing tuple snapshot; block in-place reroute; documented stop/recovery/re-dispatch | D2 | T-ROUTE | NOT_IMPLEMENTED |
| `RB-12` | Explicit fallback authorization only | Preferred agent unavailable fails; no fallback configuration; null agent auto-selects | `packages/agent-adapters/src/{pipeline,registry}.ts` | Approved fallback route model/enforcement | D1, D2 | T-ROUTE | NOT_IMPLEMENTED |

---

## 5. Section 2.5 — Prompt Relay Center

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `PR-01` | Incoming prompt envelope and sanitized preview | `prompt_versions` stores internally generated prompts; no incoming envelope or preview UI | `packages/autonomy/src/prompts.ts`, `packages/agent-adapters/src/pipeline.ts` | Envelope intake/storage/preview API/UI | D1, D6, D10 | T-RELAY | PARTIAL |
| `PR-02` | Project, connection profile, assigned agent, task, execution identifiers | Project/task ids in prompts/DB; no connection/binding/execution envelope ids | `packages/autonomy/src/prompts.ts`, `apps/local-runtime/src/orchestration/task-engine.ts` | Full identifier tuple on envelope and delivery | D1, D2, D6 | T-RELAY | PARTIAL |
| `PR-03` | Binding validation result | None | none | Validation result stored/displayed with typed reason | D2, D6, D10 | T-RELAY | NOT_IMPLEMENTED |
| `PR-04` | Delivery queue and delivery state | None; tasks have queue states but no prompt delivery queue | none | Prompt delivery queue/state machine | D1, D6 | T-RELAY | NOT_IMPLEMENTED |
| `PR-05` | Pending/delivered/rejected/failed deliveries | None | none | Delivery state persistence/API/UI | D1, D6, D10 | T-RELAY | NOT_IMPLEMENTED |
| `PR-06` | Retry eligible failed deliveries | Notification retry only; no prompt delivery retry | `packages/autonomy/src/notifications.ts` (unrelated) | Prompt delivery retry with eligibility/idempotency | D6, D10 | T-RELAY | NOT_IMPLEMENTED |
| `PR-07` | Delivery history and timestamps | None | none | Delivery attempt history API/UI | D1, D6, D10 | T-RELAY | NOT_IMPLEMENTED |
| `PR-08` | Reject before dispatch if tuple does not match active authorized binding | No binding validation before dispatch; only project/working-dir/agent availability checks | `packages/agent-adapters/src/pipeline.ts`, `apps/mcp-server/src/server.ts` | Pre-dispatch tuple validation enforcing fail-closed | D2 | T-ROUTE, T-RELAY | NOT_IMPLEMENTED |

---

## 6. Section 2.6 — Execution Monitor

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `EM-01` | Queued/starting/running/waiting/completed/failed/cancelled/interrupted states | Task statuses, session statuses, recovery interruption persisted | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/recovery/recovery-service.ts` | Unified execution state API/UI; “waiting” semantics display | D5, D10 | Existing local-runtime tests + T-EXEC | PARTIAL |
| `EM-02` | Live or refreshed sanitized output/logs | Output stored after execution; `task.output` events exist; no live stream/API | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/events/event-bus.ts`, `packages/autonomy/src/api-server.ts` | SSE/live output stream or bounded refresh endpoint + UI | D5, D10 | T-EXEC | PARTIAL |
| `EM-03` | Agent and process identity | Session stores agent_id, pid, executable, command_id, args; no API/UI | `apps/local-runtime/src/supervisor/process-supervisor.ts` | Execution/session API exposing identity | D5, D10 | T-EXEC | PARTIAL |
| `EM-04` | Project and execution identity | Task/session/evidence carry project/task ids; no execution API | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Execution id exposure/provenance | D2, D5, D10 | T-EXEC, T-ROUTE | PARTIAL |
| `EM-05` | Start time, elapsed time, exit status | Session/task result store timestamps, duration, exit code; no API/UI | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Execution API/UI presentation, live elapsed | D5, D10 | T-EXEC | PARTIAL |
| `EM-06` | Pause, resume, and stop actions where supported | Orchestrator project-level pause/resume/cancel/run; engine `cancelTask`; supervisor `terminateTask` not exposed | `packages/autonomy/src/{orchestrator,api-server}.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Selected-execution stop, task-level controls where supported, UI | D5, D10 | T-EXEC | PARTIAL |
| `EM-07` | Timeout, crash, stalled-process, API-limit, network-disconnect alerts | Timeout/failed/recovery task events exist; notifications map some failures; stalled only iteration limit; no API-limit/network alert pipeline | `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/agent-adapters/src/types.ts` | Stalled detector, crash/rate-limit/network alerts with explicit classification | D5, D8 | T-EXEC, T-NOTIF | PARTIAL |
| `EM-08` | Process controls operate only on selected authorized execution; no effect on unrelated projects/agents | No execution control API; existing orchestrator cancel operates on active task of that project; supervisor checks project ownership | `packages/autonomy/src/orchestrator.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Scoped control endpoints and tests proving no cross-project effect | D5 | T-EXEC | PARTIAL |

---

## 7. Section 2.7 — Response & Report Center

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RR-01` | Agent report and execution summary | Evidence stores sanitized stdout/stderr; MCP `get_agent_report`; adapter summary is not persisted separately | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/agent-adapters/src/{pipeline,types}.ts`, `apps/mcp-server/src/server.ts` | Persist execution summary/report object; report UI | D7, D10 | T-REPORT | PARTIAL |
| `RR-02` | Changed/created/deleted file manifest | `filesChanged` captured from git diff output; no created/modified/deleted distinction | `apps/local-runtime/src/execution/diff-collector.ts`, `packages/contracts/src/contracts.ts` | Git status manifest with create/modify/delete classification | D7 | T-REPORT | PARTIAL |
| `RR-03` | Git diff and Git status evidence | Unified diff collected (`collectGitDiff`), stored in evidence JSON; git status not captured | `apps/local-runtime/src/execution/diff-collector.ts`, `apps/local-runtime/src/orchestration/task-engine.ts` | Git status capture/storage/display | D7 | T-REPORT | PARTIAL |
| `RR-04` | Build and test results, including skipped tests | TestResult includes skipped; `verificationRunner` is optional and not configured in dashboard/MCP CLIs; no build result field | `packages/contracts/src/contracts.ts`, `packages/agent-adapters/src/pipeline.ts`, `apps/dashboard/src/cli.ts`, `apps/mcp-server/src/cli.ts` | Build evidence field; production verification runner decision; expose “not collected” honestly | D0, D7 | T-REPORT; existing MCP/autonomy tests use injected verificationRunner | PARTIAL |
| `RR-05` | Sanitized stdout/stderr and error logs | Sanitized at record time; task detail returns capped stdout/stderr; MCP returns sanitized report | `apps/local-runtime/src/execution/sanitizer.ts`, `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/api-server.ts` | Log viewer UI/search; stream; ensure caps consistent | D5, D7, D10 | T-REPORT, T-EXEC | PARTIAL |
| `RR-06` | Exit code and execution metadata | Task result stores exitCode/start/finish/duration; sessions store pid/executable/timings | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Report API/UI with complete metadata | D5, D7, D10 | T-REPORT | PARTIAL |
| `RR-07` | Report history and comparison | Evidence tables persist multiple runs; no history list/compare API/UI | `apps/local-runtime/src/database/migrations.ts` (`task_evidence`) | Report list/search/compare | D7, D10 | T-REPORT | NOT_IMPLEMENTED |
| `RR-08` | Return-to-ChatGPT/tool-retrieval status | `ReviewEngine.listPendingExternalReviews` tracks completed tasks without external review; dashboard API only; no MCP tool | `packages/autonomy/src/review.ts`, `packages/autonomy/src/api-server.ts`, `apps/mcp-server/src/server.ts` | Status field/endpoint/UI; honest semantics (pending retrieval, not conversation delivery) | D7, D10 | T-REPORT | PARTIAL |
| `RR-09` | Distinguish agent-reported success, verified evidence, and ChatGPT review decision | Completion gate requires verified evidence; `review_decisions` separates local/external; UI shows status/evidence/reviews | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/review.ts`, `packages/autonomy/public/index.html` | Explicit three-way labels in report UI; external review submission not exposed via MCP | D7, D10 | Existing local-runtime evidence gate tests; T-REPORT | PARTIAL |
| `RR-10` | Do not label task/project successful solely because agent claims completion | `reviewAndComplete()` gate + `ReviewEngine` local evidence review; direct `completed` transition forbidden | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/review.ts` | Preserve; add UI wording tests/checks | D7, D10 | Existing local-runtime INT-001/review tests passed | IMPLEMENTED_VERIFIED (backend) |

---

## 8. Section 2.8 — Execution Control

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `EC-01` | Continuous Project Mode and Task Completion Mode | Mode detection module; orchestrator supports both modes; dashboard orchestrator form/mode select | `packages/autonomy/src/execution-mode.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/public/index.html` | Structured control UI | D10 | Existing autonomy tests passed (both modes; ambiguity) | PARTIAL |
| `EC-02` | Current mode and scope summary | Orchestrator state has mode/phase/plan/instruction; UI shows JSON textarea | `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/public/index.html` | Readable scope summary/UI; no silent scope expansion display | D10 | T-UI + existing orchestrator tests | PARTIAL |
| `EC-03` | Start, pause, resume, stop controls | Project-level API/UI buttons for orchestrator start/pause/resume/cancel/run; no stop-all-agents or task-level start/pause/resume/stop | `packages/autonomy/src/{orchestrator,api-server}.ts`, `packages/autonomy/public/index.html` | Task/execution controls, stop-all scoped, confirmations | D5, D10 | T-EXEC | PARTIAL |
| `EC-04` | Retry limits and current retry count | Retry policy stored per task (default maxRetries 2); attemptCount persisted; correction cap configurable in constructor | `apps/local-runtime/src/config/config.ts`, `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/orchestrator.ts` | Display/edit retry limits and retry count API/UI | D5, D10 | T-EXEC + T-UI | PARTIAL |
| `EC-05` | Approval-required/paused state | Tasks enter `awaiting_approval`; persisted approval verified; orchestrator pauses; UI approve/deny inside task detail only | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `packages/autonomy/src/api-server.ts` | Dedicated approval view, pending list, reasons | D5, D10 | Existing MCP/approval tests (MCP high-risk test passed) + T-UI | PARTIAL |
| `EC-06` | Current execution-loop state | `orchestrator_state` persisted (phase, status, iterations, lastError, activeTaskId); overview returns states | `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/api-server.ts` | Structured loop state UI | D10 | T-UI | PARTIAL |
| `EC-07` | No silent scope expansion; Task mode stops after requested task; Continuous within goal/permissions | Orchestrator creates backlog from instruction/requirements; ambiguous instruction stops with clarification; max iterations; correction cap; TaskCompletion test stops after one task | `packages/autonomy/src/{execution-mode,orchestrator,requirements}.ts` | Explicit scope summary/confirmation; prevent Dashboard from silently adding unrelated requirements | D10 | Existing autonomy tests passed (clarification, single-task scope) + T-ROUTE/T-UI | PARTIAL |

---

## 9. Section 2.9 — Recovery & Event Center

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RE-01` | Agent crash and process-exit events | Supervisor emits `process_terminated`; recovery marks in-flight tasks failed with `agent_crash` and retries/escalates; audit entries written | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/recovery/recovery-service.ts` | Crash event surfacing/center UI; dedicated crash classification where missing | D5, D8, D10 | Existing local-runtime recovery tests passed; T-EXEC | PARTIAL |
| `RE-02` | API/rate-limit events | Adapter error classification recognizes `rate_limited`/`quota_exceeded`; no event/alert/center | `packages/agent-adapters/src/types.ts`, `packages/agent-adapters/src/pipeline.ts` | API/rate-limit event type, alert, center display | D5, D8, D10 | T-EXEC, T-NOTIF | PARTIAL |
| `RE-03` | Network and MCP connection failures | No network-specific handling; MCP transport errors return safe JSON | `apps/mcp-server/src/transports.ts` | Network/MCP failure events, diagnostics, alerts | D3, D5, D8 | T-CONN, T-EXEC | NOT_IMPLEMENTED |
| `RE-04` | Interrupted execution and checkpoint state | `RecoveryService` marks open sessions/tasks interrupted; orchestrator state checkpoint persisted | `apps/local-runtime/src/recovery/recovery-service.ts`, `packages/autonomy/src/orchestrator.ts` | Recovery/checkpoint API/UI; per-task checkpoint detail | D5, D10 | Existing local-runtime recovery tests passed + T-EXEC | PARTIAL |
| `RE-05` | Retry and recovery history | Audit log/events record recovery/retries; no API/UI | `apps/local-runtime/src/events/{audit-log,event-bus}.ts` | History listing/API/UI | D5, D9, D10 | T-EXEC, T-SEC | PARTIAL |
| `RE-06` | Resume eligibility and resume outcome | Recovery report exposed in overview; orchestrator resume exists; no eligibility API/outcome tracking | `apps/local-runtime/src/recovery/recovery-service.ts`, `packages/autonomy/src/orchestrator.ts`, `packages/autonomy/src/api-server.ts` | Resume eligibility evaluation/outcome API/UI | D5, D10 | T-EXEC | PARTIAL |
| `RE-07` | Stalled execution alerts | Only orchestrator iteration-limit path emits `stalled_execution` notification | `packages/autonomy/src/orchestrator.ts` | Real stalled-process detection (elapsed/heartbeat) and single-fire alert | D5, D8 | T-EXEC, T-NOTIF | PARTIAL |
| `RE-08` | Security and authorization events | Audit log records authorization/policy/approval/review/task events; no API/UI | `apps/local-runtime/src/events/audit-log.ts` | Audit inspection API/center UI | D9, D10 | T-SEC | PARTIAL |
| `RE-09` | Recovery preserves project, execution, binding, task identity; never resumes under different agent/project without explicit authorized change | Project/task identity preserved; high-risk escalation; no auto-complete; no binding/connection identity exists | `apps/local-runtime/src/recovery/recovery-service.ts`, `packages/agent-adapters/src/pipeline.ts` | Persist/restore routing tuple; block silent different-agent resume; tests | D2, D5 | T-ROUTE | PARTIAL |

---

## 10. Section 2.10 — Notification Center

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `NC-01` | Desktop notification ON/OFF | `desktopEnabled` setting; PowerShell WinForms notifier; UI select; Windows platform check | `packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html` | Real toast execution verification | D8, D11 | Existing autonomy test uses fake notifier (passed); live toast NOT VERIFIED | IMPLEMENTED_NOT_VERIFIED |
| `NC-02` | Desktop sound ON/OFF | `soundEnabled` setting; PowerShell WPF sound player; UI select | `packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html` | Real sound execution verification | D8, D11 | Existing autonomy test uses fake sound (passed); live sound NOT VERIFIED | IMPLEMENTED_NOT_VERIFIED |
| `NC-03` | Sound volume 0–100% | Backend stores/clamps `soundVolume` 0..1; UI input labeled 0-1 | `packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html`, `packages/autonomy/src/api-server.ts` | 0–100% contract/UI mapping and validation tests | D8, D10 | T-NOTIF | PARTIAL |
| `NC-04` | Telegram notification ON/OFF | `telegramEnabled` setting; Bot API sender via fetch; chat ID setting; UI select; token env-only | `packages/autonomy/src/notifications.ts`, `packages/autonomy/public/index.html`, `.env.example` | Real delivery verification; connection validation | D8, D11 | Existing autonomy test uses fake Telegram (passed); live delivery NOT VERIFIED | PARTIAL |
| `NC-05` | Optional sound selection and event preferences where supported | `enabledEvents` accepted by settings API; no UI; no sound selection | `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/api-server.ts` | Event preference UI and optional sound selection | D8, D10 | T-NOTIF + T-UI | PARTIAL |
| `NC-06` | Test notification actions | `POST /api/notifications/test`; UI “Send test” button; retry button | `packages/autonomy/src/{notifications,api-server}.ts`, `packages/autonomy/public/index.html` | Telegram-specific validation; honest per-channel result display | D8, D10 | Existing API support; default transports unverified | PARTIAL |
| `NC-07` | Completion, failure, crash, stalled, approval, recovery notification history | Delivery records persist per channel/event; list API; UI table; mappings for completion/failure/timeout/approval/escalation/limit | `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html` | Recovery/stalled(real)/runtime_failure/API-limit/network events wiring; filtered history UI | D5, D8, D10 | Existing test covers deliveries; T-NOTIF for new events | PARTIAL |
| `NC-08` | Channel independence (disabling one never disables others) | `notify()` gates each channel independently; settings independent | `packages/autonomy/src/notifications.ts` | Ensure UI/backend stay independent; full channel matrix test | D8 | Existing autonomy test passed (sound OFF kept desktop+telegram; telegram OFF kept sound) | IMPLEMENTED_VERIFIED |
| `NC-09` | Completion message includes project name, task name, status, review/testing status, remaining requested tasks, report reference when safely available | Task completion notification has task title/status/evidence hash; project completion has verified progress/remaining count | `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/orchestrator.ts` | Add missing fields (project name, review/testing status, remaining tasks, report ref) | D8 | T-NOTIF | PARTIAL |
| `NC-10` | Failure events must never produce success notifications | Failure mappings use FAILURE titles; success only on `task.completed`/project completion | `packages/autonomy/src/notifications.ts` | Explicit automated assertion for no success on failure | D8 | Code inspection; add T-NOTIF | IMPLEMENTED_NOT_VERIFIED |
| `NC-11` | Delivery idempotent; prevent duplicate notifications for same event | `UNIQUE(event_key, channel)`; delivered rows skipped; retry only failed/pending | `packages/autonomy/src/notifications.ts`, `apps/local-runtime/src/database/migrations.ts` | Preserve; test across all channels/events | D8 | Existing autonomy test passed (dedupe + idempotent retry) | IMPLEMENTED_VERIFIED |
| `NC-12` | Telegram tokens/secrets use secure credential storage; never committed/logged | Token from `RELAY_TELEGRAM_BOT_TOKEN` env only; never stored/returned; not logged | `packages/autonomy/src/notifications.ts`, `packages/autonomy/src/api-server.ts`, `.env.example` | Wire credential store or formally keep env-only; remove weak XOR fallback; DPAPI verification | D0, D8 | T-NOTIF; code search shows secret-store module unused | PARTIAL |

---

## 11. Section 2.11 — Security & Permissions

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `SP-01` | MCP authentication and authorization visibility | MCP loopback HTTP optional Bearer token; non-loopback refused; stdio local trust; no status API/UI | `apps/mcp-server/src/{transports,config}.ts`, `packages/autonomy/src/api-server.ts` | Connection/auth status API and Security Center display | D3, D9, D10 | Existing MCP auth/loopback test passed (3/4 tests); T-CONN | PARTIAL |
| `SP-02` | Secure credential storage status | Unused `windows-sqlite-secret-store.ts` exists (keytar + weak XOR fallback); Telegram token env-only | `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts` (not exported/imported) | Wire secure store or env-only status; credential status API/UI; DPAPI verification | D8, D9, D10 | T-SEC, T-NOTIF | PARTIAL |
| `SP-03` | Agent execution permissions | Command policy allowlist, canonical executable + SHA-256, shell/metachar denial, env allowlist, risk gating; no UI/config management | `apps/local-runtime/src/policy/command-policy.ts` | Permission view/configuration API/UI; per-agent permissions | D4, D9, D10 | Existing local-runtime policy tests passed; T-AGENT | PARTIAL |
| `SP-04` | Authorized project working directories | Register/list/verify; project path validation; UI table + authorize form; no revoke route | `apps/local-runtime/src/authorization/project-authorization.ts`, `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html` | Revoke/suspend API/UI; project detail/permissions display | D9, D10 | Existing local-runtime authorization tests passed; T-SEC | PARTIAL |
| `SP-05` | Per-project and per-agent permissions | Per-project `allowedOps` stored/enforced (`read`/`write`/`exec`); no per-agent permissions | `apps/local-runtime/src/authorization/project-authorization.ts`, `apps/local-runtime/src/policy/command-policy.ts` | Per-agent permissions and UI management | D4, D9, D10 | T-ROUTE, T-AGENT | PARTIAL |
| `SP-06` | Destructive-operation approval policy | `destructive`/`push` require persisted per-task approval; supervisor verifies; approval_requests table; UI approve/deny in task detail | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `packages/autonomy/src/api-server.ts` | Approval policy configuration/visibility; dedicated center; expiry UX | D5, D9, D10 | Existing local-runtime/MCP approval tests passed | PARTIAL |
| `SP-07` | Access control | Single Bearer token; loopback host refusal; Origin check; body cap; token in browser localStorage; no session/CSRF/rate limit | `packages/autonomy/src/api-server.ts`, `packages/autonomy/public/index.html` | HttpOnly session + CSRF + rate limit + strict CSP + remove localStorage token | D9 | Existing auth/origin/non-loopback tests passed; T-SEC for new hardening | PARTIAL |
| `SP-08` | Audit log inspection | `audit_events` written for authorization/policy/task/approval/review/mcp/notification events; no API/UI | `apps/local-runtime/src/events/audit-log.ts` | Paginated/filter audit API and Security Center view | D9, D10 | T-SEC | PARTIAL |
| `SP-09` | Security alerts | No security alert feed | none | Security alert/event model, API, UI | D9, D10 | T-SEC | NOT_IMPLEMENTED |
| `SP-10` | Dashboard must not expose local runtime publicly by default | API refuses non-loopback bind (`0.0.0.0` rejected and tested); loopback default | `packages/autonomy/src/api-server.ts` | Preserve in all new endpoints/settings | D9 | Existing autonomy test passed (non-loopback refusal) | IMPLEMENTED_VERIFIED |
| `SP-11` | Remote access requires explicitly configured secure transport and authentication | No remote mode; non-loopback always refused | `packages/autonomy/src/api-server.ts` | Decision + secure TLS/session design if remote mode approved | D0, D9 | T-SEC | NOT_IMPLEMENTED |

---

## 12. Section 2.12 — System Settings

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `SS-01` | Runtime and MCP configuration | Env vars/constructor options (`.env.example`); `/health` shows schema/lifecycle; no settings API/UI | `.env.example`, `apps/dashboard/src/cli.ts`, `apps/mcp-server/src/config.ts`, `apps/local-runtime/src/config/config.ts` | Read/edit runtime/MCP settings with validation and audit | D9, D10 | T-SEC | NOT_IMPLEMENTED |
| `SS-02` | Agent executable/configuration settings | Env overrides (`RELAY_CLAUDE_BIN`, etc.); probe/config in memory; no persistent config/UI | `packages/agent-adapters/src/{types,registry}.ts`, `.env.example` | Persisted validated agent settings API/UI | D4, D10 | T-AGENT | PARTIAL |
| `SS-03` | Connection profile management | None | none | Profile CRUD/settings UI | D3, D10 | T-CONN | NOT_IMPLEMENTED |
| `SS-04` | Timeout and retry defaults | Runtime config defaults (`defaultTimeoutMs`, `maxTimeoutMs`, `defaultRetryPolicy`); no API/UI | `apps/local-runtime/src/config/config.ts` | View/edit validated settings API/UI | D9, D10 | T-SEC | PARTIAL |
| `SS-05` | Storage and retention settings | SQLite path env only; no retention policy/API/UI | `apps/local-runtime/src/config/config.ts` | Storage/retention settings and enforcement | D9, D10 | T-SEC | NOT_IMPLEMENTED |
| `SS-06` | Backup and recovery settings | Recovery service startup; SQLite DB file; no backup API/UI or settings | `apps/local-runtime/src/recovery/recovery-service.ts` | Backup endpoint (for example `VACUUM INTO`), path validation, recovery settings UI | D9, D10 | T-SEC | NOT_IMPLEMENTED |
| `SS-07` | Application version and diagnostics | `/health` returns schemaVersion/runtimeState; contracts version constant; no diagnostics API/UI | `packages/autonomy/src/api-server.ts`, `packages/contracts/src/contracts.ts` | Version/diagnostics endpoint and System Settings display | D9, D10 | T-SEC | PARTIAL |
| `SS-08` | Update settings | None | none | Honest not-supported/version display or approved update mechanism | D9, D10 | T-UI | NOT_IMPLEMENTED |
| `SS-09` | Secrets masked in UI; configuration changes validated and audited | Notification settings updates audited; token never exposed; no general config API | `packages/autonomy/src/{notifications,api-server}.ts` | Masking/validation/audit for all settings endpoints | D9, D10 | T-SEC | PARTIAL |

---

## 13. Section 3 — Project-Isolated AI Agent Routing (Mandatory)

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RT-01` | Binding identity fields: `binding_id`, `project_id`, `chat_connection_id`, `agent_id`, `routing_policy`, `enabled`, `created_at`, `updated_at`, `created_by` / audit actor | None | none | Binding table/contract/validation/audit fields | D1, D2 | MIG-v4, T-ROUTE | NOT_IMPLEMENTED |
| `RT-02` | Dispatch envelope carries `project_id`, `chat_connection_id`, `agent_id`, `binding_id`, `task_id`, `execution_id`, `prompt_id`/immutable version | Task has project/task/agent; prompt version stored per task; no connection/binding/execution envelope ids | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/prompts.ts` | Envelope/routing tuple model and persistence | D1, D2, D6 | T-ROUTE, T-RELAY | PARTIAL |
| `RT-03` | Pre-dispatch verification (7 checks): project authorized/active; connection configured/authenticated; binding exists/enabled/matches project+connection; agent available/permitted; working dir belongs to project; envelope matches binding; policy permits dispatch | Only project/working-dir auth, task status, approval, and preferred-agent availability are enforced; no binding/connection/envelope check | `apps/local-runtime/src/authorization/project-authorization.ts`, `packages/agent-adapters/src/pipeline.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Binding-aware pre-dispatch guard with all 7 checks | D2 | T-ROUTE | PARTIAL (3 of 7 concepts partially covered; binding checks missing) |
| `RT-04` | Any mismatch fails closed; block delivery; record sanitized audit event; clear reason; no fallback unless explicitly configured/approved | Explicit preferred agent unavailable fails closed and emits event; project/auth failures fail; no binding mismatch path; null agent auto-selects | `packages/agent-adapters/src/{pipeline,registry}.ts`, `apps/local-runtime/src/events/audit-log.ts` | Binding fail-closed behavior, typed reasons, audit, explicit fallback model | D2 | T-ROUTE | PARTIAL (unsafe auto-select gap) |
| `RT-05` | Project A prompt never delivered to Project B route | No route model; project working-dir/ownership checks prevent cross-project path use; evidence/task ownership verified | `apps/local-runtime/src/authorization/project-authorization.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/orchestration/task-engine.ts` | Route-level cross-project enforcement | D2 | T-ROUTE | PARTIAL |
| `RT-06` | Project queues and execution state scoped by project identity | Tasks/sessions/evidence/orchestrator_state scoped by project; no prompt delivery queue; per-project concurrency cap | `apps/local-runtime/src/orchestration/task-engine.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts`, `packages/autonomy/src/orchestrator.ts` | Project-scoped prompt queue/delivery state and route isolation | D2, D5, D6 | T-EXEC, T-RELAY | PARTIAL |
| `RT-07` | Agent processes receive only authorized project working dir and task context | Supervisor verifies working dir realpath via policy/project auth; env allowlist; prompt built from task only | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/policy/command-policy.ts`, `packages/agent-adapters/src/pipeline.ts` | Binding/connection context and immutable route tuple passed/stored; prove isolation | D2 | Existing local-runtime auth/policy tests passed; T-ROUTE | PARTIAL |
| `RT-08` | Concurrent executions do not share mutable workspace unless explicitly coordinated; isolated workspaces/Git worktrees where necessary | Per-project concurrency cap 1; no worktrees; no explicit workspace coordination | `apps/local-runtime/src/config/config.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Worktree/workspace isolation or explicit documented coordination policy | D2, D5 | T-ROUTE, T-EXEC | NOT_IMPLEMENTED |
| `RT-09` | Reports, diffs, logs, artifacts, notifications retain originating project and execution identifiers | Evidence/events/tasks retain project/task ids; notifications retain optional project/task ids; execution session id not attached to reports/notifications; no chat/binding ids | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/notifications.ts` | Full provenance: connection/binding/execution/prompt ids on reports/evidence/notifications | D2, D7 | T-REPORT, T-NOTIF | PARTIAL |
| `RT-10` | Report never attached to another project's task | Evidence insert linked to task/project; `reviewAndComplete` checks evidence task/project ownership and hash; `ReviewEngine` checks ownership; audit denial | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/review.ts` | Preserve; add provenance tests for new report views | D7 | Existing local-runtime INT-001/review tests passed | IMPLEMENTED_VERIFIED (backend) |
| `RT-11` | Binding changes must not silently reroute already-running executions; reassignment requires stop/recovery/re-dispatch + explicit authorization | No bindings; task.agentId persisted; no reassignment API; orchestrator preferredAgent stored at start; pipeline prefers option/task agent | `packages/agent-adapters/src/pipeline.ts`, `packages/autonomy/src/orchestrator.ts` | Immutable route snapshot; block in-place reroute; explicit stop/recovery/re-dispatch flow | D2 | T-ROUTE | NOT_IMPLEMENTED |
| `RT-12` | Multiple agents concurrently for separate projects/explicit independent tasks; each execution has immutable routing tuple and isolated context | Supervisor allows concurrency across projects (cap 1 each); registry busy blocks same agent globally; no route tuple; no orchestration multi-project worker | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `packages/agent-adapters/src/registry.ts`, `packages/autonomy/src/orchestrator.ts` | Immutable routing tuple, multi-project execution coordination, isolated context | D2, D5 | T-ROUTE, T-EXEC | PARTIAL |
| `RT-13` | Shared-agent concurrency controlled to prevent working-directory collisions, process confusion, cross-project exposure | Registry marks agent busy globally, preventing same-agent concurrent use; per-project cap; no worktree; no cross-project route | `packages/agent-adapters/src/registry.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Document/enforce shared-agent policy with route/workspace isolation if enabled | D2, D5 | T-ROUTE | PARTIAL |
| `RT-14` | User can see bound profile/agent/policy/next route/blocked reason/change actor+time; changes auditable | None for bindings; general audit log exists but no API/UI | `apps/local-runtime/src/events/audit-log.ts` | Effective route API/UI, binding audit history, blocked reason display | D2, D10 | T-ROUTE, T-UI | NOT_IMPLEMENTED |

---

## 14. Section 4 — Dashboard UX and Operational Requirements

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UX-01` | Consistent professional desktop-first interface | One basic flat HTML page with inline CSS/JS | `packages/autonomy/public/index.html` | Full shell/design system for 12 sections | D10 | T-UI (visual/manual) | PARTIAL |
| `UX-02` | Persistent navigation for 12 sections | 8 flat stacked sections; no sidebar/persistent nav | `packages/autonomy/public/index.html` | 12-section persistent nav | D10 | T-UI | NOT_IMPLEMENTED |
| `UX-03` | Show global runtime/connection health without fabricating status | Runtime state pill from `/api/overview`; no connection health | `packages/autonomy/public/index.html`, `packages/autonomy/src/api-server.ts` | Global connection/MCP health without fake values | D10 | T-UI + T-CONN | PARTIAL |
| `UX-04` | Clear status labels and accessible visual distinctions | Status pills for some fields; no confirmed accessibility verification | `packages/autonomy/public/index.html` | Accessible labels/contrast/keyboard semantics; verification | D10 | T-UI | PARTIAL |
| `UX-05` | Search/filtering for executions, reports, events, bindings | None | none | Search/filter APIs and UI controls | D5, D7, D9, D10 | T-UI + API tests | NOT_IMPLEMENTED |
| `UX-06` | Confirm destructive or scope-changing actions | No confirmation flow except authorize consent checkbox; no confirmation dialogs | `packages/autonomy/public/index.html` | Confirmation for stop/revoke/binding edits/settings changes | D10 | T-UI | PARTIAL |
| `UX-07` | Loading, empty, unavailable, error states | Some empty-state table text and error text; no systematic states | `packages/autonomy/public/index.html` | Systematic loading/empty/unavailable/error/disconnected states | D10 | T-UI | PARTIAL |
| `UX-08` | All controls invoke real backend operations; no decorative controls as functional | Existing controls call real API endpoints | `packages/autonomy/public/index.html`, `packages/autonomy/src/api-server.ts` | Preserve for all 12 sections; enforce via review/checklist | D10 | T-UI | PARTIAL |
| `UX-09` | Sensitive values masked and secrets redacted from logs | Token not rendered; server sanitizer/redaction; no log viewer | `packages/autonomy/src/notifications.ts`, `apps/local-runtime/src/execution/sanitizer.ts` | Masking across new settings/connection/profile screens; log viewer redaction | D9, D10 | T-SEC, T-UI | PARTIAL |
| `UX-10` | Keyboard accessibility and responsive layouts for desktop web view | Responsive grid CSS exists; no keyboard/a11y verification | `packages/autonomy/public/index.html` | Keyboard navigation/focus management/accessible controls and verification | D10 | T-UI | PARTIAL (UNVERIFIED) |

---

## 15. Section 5 — Data and API Requirements

| Req ID | Requirement | Existing implementation | Source file(s) | Missing implementation | Phase | Verification test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DA-01` | Connection profiles persistence | None | none | Table/contracts/service/API | D1, D3 | MIG-v4, T-CONN | NOT_IMPLEMENTED |
| `DA-02` | Agent records and configurations persistence | Probes in memory; env overrides; sessions store agent ids | `packages/agent-adapters/src/registry.ts`, `apps/local-runtime/src/supervisor/process-supervisor.ts` | Persistent agent config/enable state | D1, D4 | T-AGENT | PARTIAL |
| `DA-03` | Project-agent bindings, routing policy, binding audit history | None | none | Binding tables/constraints/audit/history API | D1, D2 | T-ROUTE, MIG-v4 | NOT_IMPLEMENTED |
| `DA-04` | Prompt envelopes and delivery attempts | `prompt_versions` only (internally generated prompts) | `packages/autonomy/src/prompts.ts` | Envelope + delivery attempt tables/states/history | D1, D6 | T-RELAY | PARTIAL |
| `DA-05` | Executions and process state | `agent_execution_sessions` persists sessions (pid, executable, hash, args, status, timings); no API exposure | `apps/local-runtime/src/supervisor/process-supervisor.ts`, `apps/local-runtime/src/database/migrations.ts` | Execution API/UI and provenance link | D5, D10 | T-EXEC | PARTIAL |
| `DA-06` | Reports, diffs, test results, evidence references | `task_evidence` (stdout/stderr sanitized, diff, testResults, filesChanged, metrics, contentHash), `review_decisions`, `prompt_versions`; task detail API | `apps/local-runtime/src/orchestration/task-engine.ts`, `packages/autonomy/src/review.ts`, `packages/autonomy/src/api-server.ts` | Report list/search/compare/export, provenance, git status/build results, return-to-ChatGPT status | D7 | T-REPORT | PARTIAL |
| `DA-07` | Notification preferences and idempotent delivery records | `notification_settings`, `notification_deliveries` with unique event/channel | `apps/local-runtime/src/database/migrations.ts`, `packages/autonomy/src/notifications.ts` | Event wiring/message fields/volume unit/credential store | D8 | Existing autonomy notification test passed; T-NOTIF | PARTIAL |
| `DA-08` | Security policies and audit events | `audit_events`, `projects`, `project_authorizations`, `approval_requests`; policy templates in runtime memory | `apps/local-runtime/src/{events/audit-log,authorization/project-authorization,orchestration/task-engine,policy/command-policy}.ts` | Security policy persistence/config, audit query API, security alerts | D9 | Existing local-runtime tests passed; T-SEC | PARTIAL |
| `DA-09` | All writes validate ownership and relationships server-side | Project authorization and task/project/evidence checks exist; supervisor DB claims; review ownership checks | `apps/local-runtime/src/**`, `packages/autonomy/src/{review,api-server}.ts` | Server-side validation for all new entities/endpoints (bindings, profiles, settings, deliveries) | D2, D3, D6, D9 | T-ROUTE, T-CONN, T-RELAY, T-SEC | PARTIAL |
| `DA-10` | Project/connection/agent binding validation enforced in runtime immediately before dispatch | Not implemented; dispatch checks only project auth/task/approval/agent availability | `packages/agent-adapters/src/pipeline.ts`, `apps/mcp-server/src/server.ts` | Pre-dispatch binding guard in runtime | D2 | T-ROUTE | NOT_IMPLEMENTED |

---

## 16. Section 6 — Acceptance Criteria Coverage

These are the 21 acceptance checkboxes in specification §6. None is fully satisfied today; the table records the real current state.

| # | Acceptance criterion | Mapped requirements | Current status | Planned verification |
| --- | --- | --- | --- | --- |
| 1 | All 12 navigation sections present and documented | UX-02, §1–§12 | NOT MET (8 flat sections; no 12-nav) | T-UI + docs |
| 2 | Overview reflects real runtime state and marks unavailable data | OV-01–OV-08 | NOT MET (partial overview; no unavailable markers, no connection/MCP/execution counts) | T-UI + API tests |
| 3 | Connection Center can test and display supported connection profiles | CC-01–CC-08 | NOT MET (no profiles/test/center) | T-CONN |
| 4 | Agent Manager discovers and reports actual agent availability | AM-01–AM-10 | PARTIAL (discovery/list exists; no manager controls; real CLIs unverified) | T-AGENT; existing probe tests fail on Windows fixtures |
| 5 | Users can manually create and edit project-specific connection-to-agent bindings | RB-01–RB-07, RT-01 | NOT MET (no binding model/API/UI) | T-ROUTE + T-UI |
| 6 | Exclusive routing is the default policy | RB-03, RB-08 | NOT MET (no policy; null agent auto-selects) | T-ROUTE |
| 7 | Missing or mismatched bindings block prompt dispatch | RB-08, PR-08, RT-03, RT-04, DA-10 | NOT MET (no binding check) | T-ROUTE, T-RELAY |
| 8 | Project A prompt cannot be delivered through Project B binding | RB-08, RT-05, RT-10 | NOT MET for routing (path/task/evidence isolation exists) | T-ROUTE |
| 9 | Multiple agents work concurrently without cross-project context leakage | RB-09, RB-10, RT-08, RT-12, RT-13 | NOT MET (per-project cap, global agent busy, no route/workspace isolation) | T-ROUTE, T-EXEC |
| 10 | Binding changes do not silently reroute running executions | RB-11, RT-11 | NOT MET (no binding model/reassignment rule) | T-ROUTE |
| 11 | Prompt Relay Center shows delivery state and route identity | PR-01–PR-08 | NOT MET | T-RELAY + T-UI |
| 12 | Execution Monitor controls only the selected authorized execution | EM-01–EM-08 | PARTIAL (project-scoped orchestrator controls exist; no execution control API/UI/monitor) | T-EXEC |
| 13 | Response & Report Center preserves project/task/execution provenance | RR-01–RR-10, RT-09 | PARTIAL (project/task/evidence provenance exists; connection/binding/execution provenance missing; no center) | T-REPORT |
| 14 | Execution Control supports both modes without unauthorized scope expansion | EC-01–EC-07 | PARTIAL (modes/detection/orchestrator exist; scope summary and controls incomplete) | Existing autonomy tests + T-UI |
| 15 | Recovery preserves execution and binding identity | RE-01–RE-09 | PARTIAL (project/task recovery verified; no binding identity exists; recovery/event center absent) | Existing local-runtime recovery tests + T-ROUTE + T-EXEC |
| 16 | Desktop sound, desktop notifications, and Telegram have independent controls | NC-01, NC-02, NC-04, NC-08 | PARTIAL (backend independence verified by test; live transports unverified; UI settings basic) | Existing autonomy notification test passed; T-NOTIF + T-UI |
| 17 | Duplicate completion notifications are prevented | NC-11 | MET for backend (unique event/channel + delivered skip; verified test); UI/history center partial | Existing autonomy test passed; preserve in T-NOTIF |
| 18 | Security settings and audit events are available | SP-01–SP-09, RE-08 | PARTIAL (audit events written; no audit API/UI/settings center) | T-SEC + T-UI |
| 19 | System Settings validates configuration and masks secrets | SS-01–SS-09 | NOT MET (no settings API/UI beyond notifications) | T-SEC |
| 20 | Backend authorization and routing checks are tested, not merely UI behavior | DA-09, DA-10, RT-03, RT-04 | PARTIAL (existing auth/security tests pass; routing checks absent and untested) | T-ROUTE |
| 21 | Dashboard integration tests cover wrong-agent routing, cross-project isolation, concurrent agents, agent unavailability, binding changes during execution | §6, §4.4 | NOT MET (no such tests exist) | T-ROUTE, T-EXEC |

---

## 17. Specification conflict register (traceability view)

Full details are in `docs/DASHBOARD_ARCHITECTURE_AUDIT.md` §1.2. Unresolved conflicts must be decided in Phase D0 before implementation.

| ID | Conflict | Effect on traceability |
| --- | --- | --- |
| `DOC-01` | README/TECHNICAL_DECISIONS say npm; actual is pnpm | Commands/docs must be corrected; do not create second lockfile. |
| `DOC-04` | Docs choose React/Vite; actual Dashboard is vanilla HTML/JS | Spec says implement against existing architecture without unnecessary rewrites; decision required. |
| `DOC-05` | SECURITY_MODEL claims Electron dialog/keytar/DASHBOARD_BIND; actual differs | Security requirements in several rows are only partially verifiable. |
| `DOC-08` | Parent plan lists 15 MCP capability areas; canonical registry has 9 tools | Review/requirement/routing operations need runtime API or versioned registry change. |
| `DOC-09` | Parent plan describes Electron desktop; actual is PowerShell/Edge launcher | Desktop requirement traceability remains PARTIAL/UNVERIFIED. |
| `DOC-10` | Spec requires volume 0–100%; code uses 0..1 | NC-03 PARTIAL until unit decision. |
| `DOC-11` | Spec mentions explicitly configured secure remote transport; API always refuses non-loopback | SP-11 NOT_IMPLEMENTED; current refusal is safer and verified. |
| `DOC-12` | Spec adds binding/connection/envelope entities absent from schema/contracts/API/UI | All RT/DA/RB/PR routing rows NOT_IMPLEMENTED/PARTIAL. |
| `DOC-13` | Bridge-only product boundary vs no bridge implementation | Connection/ChatGPT capabilities remain NOT_IMPLEMENTED and must not be claimed. |
| `DOC-14` | Parent plan expects parallel/worktree execution; runtime is sequential per project and agent-busy | RT-08/RT-12/RT-13 PARTIAL/NOT_IMPLEMENTED. |
| `DOC-15` | Parent plan expects review/completion via MCP; not exposed as MCP tools | RR-08/RR-09 PARTIAL; real ChatGPT review flow limited. |

---

## 18. Summary counts and maintenance rule

- Requirement rows in this matrix: 12 sections plus §3–§5. Whole Dashboard sections complete: **0 of 12**.
- Requirements marked `IMPLEMENTED_VERIFIED` are limited to existing backend controls verified by executed tests: `RR-10` (evidence/completion gate), `NC-08` (notification channel independence), `NC-11` (duplicate prevention), `SP-10` (no public bind by default), `RT-10` (report/evidence project ownership).
- All routing/binding enforcement requirements (`RB-*`, `PR-08`, `RT-01`–`RT-14`, `DA-10`) are `NOT_IMPLEMENTED` or `PARTIAL` with critical gaps. **No routing UI may be built before D2 is `DONE_VERIFIED`.**
- Maintenance rule: when a phase finishes, update the affected row’s status only after the named verification test runs with real output; replace the `T-*` test ID with the actual test name and observed result. Never mark a row verified because code was written or a UI control exists.

---

*Prepared for the audit-and-preparation mission. No code implementation, commit, or push was performed.*
