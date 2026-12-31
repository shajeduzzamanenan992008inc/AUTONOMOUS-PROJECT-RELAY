# AUTONOMOUS-PROJECT-RELAY — Architecture

> Status: DRAFT (v0.1.0) · Scope: Prompt 01 (Foundation & Architecture)
> This document defines the proposed architecture. It is the source of truth for
> module boundaries and responsibilities. Implementation details that change at
> runtime belong in `COMPONENT_INTERFACES.md`.

---

## 1. Product identity

| Field | Value |
|---|---|
| Official name | `AUTONOMOUS-PROJECT-RELAY` |
| Internal codename | `relay` |
| Product type | Windows Desktop Application + Web Dashboard + Local Agent Runtime + MCP communication infrastructure |
| Primary platform | Windows 10 / Windows 11 (x64) |
| Distribution target | Windows Installer (`.exe`, NSIS) |
| NOT a target | Android, iOS, macOS, Linux, web-hosted SaaS (backend runs locally on the user's PC) |

## 2. Mission (single sentence)

RELAY is a **local orchestration layer** that lets a planning agent (ChatGPT via MCP)
dispatch coding tasks to a selected local coding agent, supervise the agent inside an
**explicitly authorized project directory**, collect evidence (logs, diffs, test results),
and return that evidence to the planner for review — without ever giving any agent
unrestricted filesystem, shell, or credential access.

### 2.1 What RELAY is NOT

- It is **not** a replacement for ChatGPT. It does not plan, design, or review code.
- It is **not** an AI model host. It ships no LLM and requires no OpenAI (or any provider) API key.
- It does **not** create or resume ChatGPT conversations. MCP tools are *invoked by the client*;
  RELAY exposes tools, it does not drive the client. See §8 and `TECHNICAL_DECISIONS.md` §7.
- It is **not** a CI system and does not build/deploy user applications.

## 3. Architectural principles

1. **Single orchestrator.** Exactly one Task Orchestration Engine owns task lifecycle and state.
   No competing orchestrators, no parallel schedulers writing the same state.
2. **Planner / Executor separation.** The planner (ChatGPT, when connected) decides *what*;
   RELAY decides *how* (dispatch, supervision, evidence collection). RELAY never invents scope.
3. **Least privilege.** Every filesystem path, command, environment variable, and agent binary
   is explicitly authorized. There is no "run anything" mode.
4. **Evidence before completion.** A task may only be marked `COMPLETED` when acceptance
   criteria and required evidence artifacts are present and validated.
5. **Local-first, offline-capable.** The backend preserves workflow state and continues permitted
   execution even when no planner is connected. The planner is an optional participant, not a
   hard dependency.
6. **Type-safe contracts.** All cross-component communication uses shared, typed contracts from a
   single `contracts` package. No ad-hoc message shapes.
7. **Preserve existing work.** The repository's `.github/` engineering kit is generic governance
   content and is preserved untouched; product documentation lives under `docs/` and source under
   `packages/`.

## 4. System context

```text
                          ┌─────────────────────────────┐
                          │        ChatGPT user          │
                          │  (planner / reviewer, when   │
                          │   MCP-connected)             │
                          └──────────────┬──────────────┘
                                         │ MCP (JSON-RPC, stdio or HTTP/SSE)
                                         ▼
   ┌──────────────────────────────────────────────────────────────┐
   │                    RELAY MCP SERVER                          │
   │  registers tools: submit_task · get_task_status · get_report │
   │                   get_diff · get_test_results · submit_correction
   │                   get_history · ping · capabilities          │
   └──────────────────────────────┬───────────────────────────────┘
                                  │ internal typed API (in-process or loopback HTTP + token)
                                  ▼
   ┌──────────────────────────────────────────────────────────────┐
   │                     RELAY LOCAL RUNTIME                      │
   │  ┌────────────────────┐  ┌────────────────────────────────┐  │
   │  │ Task Orchestration │  │ Command Execution Policy       │  │
   │  │ Engine             │  │ Project Authorization          │  │
   │  │ (queue, lifecycle, │  │ Agent Registry                │  │
   │  │  retry, acceptance)│  │ Process Supervisor            │  │
   │  └─────────┬──────────┘  └───────────────┬────────────────┘  │
   │            │                             │                   │
   │  ┌─────────▼──────────┐   ┌──────────────▼────────────────┐  │
   │  │ SQLite persistence │   │ Coding Agent Adapters         │  │
   │  │ (better-sqlite3)   │   │ claude-code · codex · gemini  │  │
   │  └────────────────────┘   └──────────────┬────────────────┘  │
   │  ┌────────────────────┐   ┌──────────────▼────────────────┐  │
   │  │ Notification Hub   │   │ Web Dashboard HTTP API        │  │
   │  │ (Windows visual +  │   │ (loopback by default; token   │  │
   │  │  sound + Telegram) │   │  auth; remote behind TLS)     │  │
   │  └────────────────────┘   └───────────────────────────────┘  │
   └──────────────────────────────────────────────────────────────┘
                                  ▲
                                  │ spawn / supervise / IPC
   ┌──────────────────────────────┴───────────────────────────────┐
   │                    DESKTOP APPLICATION (Electron)            │
   │  React renderer · project manager · agent connection mgmt ·  │
   │  task monitor · history · settings · notifications/sound     │
   └──────────────────────────────────────────────────────────────┘
```

## 5. Major components and responsibilities

### A. Desktop Application (`packages/desktop`) — Electron + React + TypeScript

| Responsibility | Detail |
|---|---|
| Project selection & management | List, add, authorize project directories. Add is gated by an explicit consent dialog; the chosen path is realpath-resolved and recorded in the project allowlist. |
| Agent connection management | Discover installed coding agents, probe capabilities, connect/disconnect, show availability. |
| Task monitoring | Live task list, per-task detail (logs, status, artifacts) via subscription to runtime events. |
| Execution history | Browse persisted tasks, reports, diffs, test results; export. |
| Settings | General, notification, sound, Telegram, security. |
| Notifications & sound | Visual toast (Electron `Notification`), completion sound with ON/OFF + volume. Toggling sound never disables visual or Telegram channels. |
| Runtime lifecycle | Spawn/attach the Local Runtime; tray presence; auto-start option. |

The desktop app is the primary operator console. It never contains the execution engine — it is a
client of the runtime.

### B. Web Dashboard (`packages/dashboard`) — React + TypeScript (Vite)

Served by the Local Runtime over HTTP. Mirrors the desktop surface (project overview, task status,
agent status, execution reports, logs/history, configuration) for browser access. Default binding is
`127.0.0.1` (loopback). Remote access is possible only with explicit auth configuration and TLS
(`TECHNICAL_DECISIONS.md` §8). It shares `contracts` types and components with the desktop renderer.

### C. RELAY MCP Server (`packages/mcp-server`)

Implements the official Model Context Protocol. Exposes **tools only**; it is a tool provider,
not a client driver. Tool set (stable IDs, contract `MCP_TOOL_SCHEMAS` in `COMPONENT_INTERFACES.md`):

| Tool | Purpose |
|---|---|
| `submit_task` | Submit a task (target, scope, mode, acceptance criteria). |
| `submit_correction` | Submit a correction task for a prior task (task completion mode, dependency-bound). |
| `get_task_status` | Poll status of one task. |
| `get_report` | Retrieve the execution report of a task. |
| `get_diff` | Retrieve the unified diff produced by a task. |
| `get_test_results` | Retrieve test evidence for a task. |
| `get_history` | Paginated execution history. |
| `ping` | Liveness. |
| `capabilities` | Declared adapter capabilities for negotiation. |

The server validates every input against a JSON Schema, enforces authorization (project allowlist,
approval flags), and forwards to the runtime via the internal API. It holds **no** filesystem,
process, or credential authority itself.

### D. RELAY Local Runtime (`packages/local-runtime`)

The execution core. Runs on the user's Windows PC as a Node.js background process, spawned by the
desktop app or standalone (headless). Responsibilities:

- Enforce the Command Execution Policy and Project Authorization on every operation.
- Run the Task Orchestration Engine (queue, lifecycle, retries, failure handling, acceptance gates).
- Supervise agent child processes (spawn, heartbeat, timeout, graceful kill, orphan cleanup).
- Collect and persist evidence: logs, unified diffs, test results, exit codes, reports.
- Serve the Web Dashboard HTTP API and the internal typed API.
- Expose event subscriptions (task/project/agent events) for desktop and dashboard.
- Persist workflow state to SQLite (WAL) so the backend can resume independently of the planner.

### E. Coding Agent Adapters (`packages/adapters`)

Extensible adapter interface `CodingAgentAdapter` implemented per agent:

| Adapter | Notes |
|---|---|
| `claude-code` | Primary. Uses the `claude` CLI in the target directory; `--print`/non-interactive mode, session resume for corrections. |
| `codex` | `codex exec` non-interactive; capability probe `codex --version`. |
| `gemini-cli` | `gemini` CLI; capability probe `gemini --version`. |
| (extensible) | New adapters register via the adapter registry; no core change. |

Every adapter implements a **verified capability interface**: a probe method returns declared
capabilities (supports `diff`, `test`, `resume`, `timeout`, etc.). No adapter is assumed to support
everything. Unknown agents are discovered but marked `unsupported` until probed and verified.

### F. Task Orchestration Engine (in `packages/local-runtime`)

- **Task queue**: ordered, prioritized, persisted (survives restart).
- **Task lifecycle**: full state machine (`TASK_LIFECYCLE.md`).
- **Dependency tracking**: a task may depend on prior tasks (e.g. a correction depends on the task it
  corrects, and on the project's plan). Dependencies must reach a terminal state before dispatch.
- **Execution monitoring**: heartbeat, wall-clock timeout, output caps.
- **Retry policy**: bounded retries with exponential backoff; escalation to `BLOCKED` after the cap.
- **Failure handling**: classify (agent crash, timeout, permission denied, provider unavailable,
  non-zero exit) and apply policy; never mark complete without evidence.
- **Report collection**: assemble logs, diff, tests, exit codes, timings into an evidence bundle.
- **Acceptance criteria**: gate `COMPLETED` on declared criteria being verifiably satisfied by evidence.
- **Workflow state persistence**: checkpoint every transition to SQLite; recover in-flight tasks on
  restart (resume or fail-safe).

### G. Notification Hub (in `packages/local-runtime` + desktop)

Independent channels, independently toggled:

| Channel | Backend | Independent toggle |
|---|---|---|
| Windows visual notification | Electron `Notification` (desktop) / `node-notifier` (headless) | Yes |
| Completion sound | Win32 sound via Electron `shell.beep()` or audio playback; volume control | Yes — OFF does not affect other channels |
| Telegram | Telegram Bot API (`node-telegram-bot-api`, optional) | Yes |
| Failure / stuck alert | Dedicated failure alerting on all enabled channels | Yes |

Sound OFF disables only the sound channel. Visual and Telegram channels remain active.

## 6. Module boundaries and dependency rules

```text
packages/
├── contracts/        # shared TS types, JSON Schemas, event names — no runtime deps
├── mcp-server/       # depends on contracts + local-runtime internal API
├── local-runtime/    # depends on contracts, adapters
│   ├── src/
│   │   ├── orchestration/   # engine, queue, lifecycle, retry
│   │   ├── security/        # project authz, command policy, secrets, prompt-injection guard
│   │   ├── processes/       # supervisor, child-process management
│   │   ├── evidence/        # log/diff/test collectors, report assembler
│   │   ├── api/             # internal typed API + dashboard HTTP API
│   │   ├── persistence/     # SQLite schema, migrations, repositories
│   │   └── notifications/   # hub, channels
├── adapters/         # depends on contracts; one module per coding agent
├── dashboard/        # React (Vite) — depends on contracts only (fetches runtime API)
└── desktop/          # Electron main + React renderer — depends on contracts, adapters metadata
```

Dependency rules (enforced in CI):

- `contracts` imports nothing from other packages.
- `mcp-server` never touches `fs`, `child_process`, or credentials directly.
- `adapters` never mutate state; they only execute within an authorized directory and return evidence.
- `dashboard` and `desktop` renderers never call the filesystem or spawn processes directly.
- The engine is the **only** writer of task state. All other modules read via the repository layer.

## 7. Execution modes

### CONTINUOUS PROJECT MODE
Trigger: user requests an entire project or complete feature set.
Behavior: RELAY creates a project-level workflow containing an ordered plan of tasks
(planning → implementation → test → review) within the authorized scope. The engine advances the
sequence, satisfying dependencies in order. No task outside the declared project scope is created.
ChatGPT (when connected) is the planner/reviewer; RELAY executes, collects evidence, and returns it.

### TASK COMPLETION MODE
Trigger: user requests a specific feature, module, or bug fix.
Behavior: RELAY creates exactly that task plus its declared necessary dependencies, and nothing else.
Scope is never expanded without a new authorization. Corrections are submitted as new tasks bound to
the prior task (via `submit_correction`), never as silent edits to a completed task.

### Scope control
- The engine refuses to create a task whose target path is outside the authorized project allowlist.
- The engine refuses to expand an existing task's scope without an explicit `authorize_scope` action.
- Bounded retries + escalation apply in both modes: repeated failures, missing permissions, crashes,
  and unavailable providers escalate to `BLOCKED` with a human-facing alert (never silent retry-forever).

## 8. ChatGPT / MCP integration constraints (documented, not assumed)

- RELAY's MCP server is **client-invoked**. ChatGPT (or any MCP client) calls RELAY's tools; RELAY
  cannot open, create, or resume a ChatGPT conversation. Design accordingly: the planner drives the
  loop when connected; RELAY preserves state and continues permitted execution when it is not.
- MCP connectivity depends on the client platform (desktop app connectors, client-side MCP support).
  Where a platform does not support MCP, that integration path is simply unavailable — the workflow
  can still run locally with the desktop app as the operator console.
- RELAY does not require OpenAI (or any provider) API access. No model/API keys are needed for
  orchestration; agent binaries are the user's own installed tools.

## 9. Persistence model (SQLite)

- Engine DB `relay.db` (WAL): `projects`, `tasks`, `task_dependencies`, `task_events`,
  `evidence`, `agents`, `approvals`, `audit_log`, `settings`, `schema_migrations`.
- Evidence artifacts (logs, diffs) stored on disk under `runtime/evidence/<task_id>/` with the
  DB storing metadata + content hashes; diffs kept as unified patches.
- Settings/secrets: non-secret settings in SQLite; **secrets in the OS credential store**
  (Windows Credential Manager via `keytar`), never in DB or source control.
- Audit log is append-only.

## 10. Key risks and mitigations (summary)

| Risk | Mitigation |
|---|---|
| Agent child process crashes / orphans | Supervisor + heartbeat + orphan cleanup; restart within retry budget. |
| Native `better-sqlite3` build on Windows | Prebuilt binaries; fallback to `node:sqlite` (Node 22+) or `sql.js`. |
| Agent not discoverable / unsupported | Capability probe on connect; adapter reports `unsupported`, never guessed. |
| Prompt injection from repo files / agent output | Untrusted-content guard: strip control chars, cap size, never re-inject raw agent output into prompts without sanitization. |
| Remote dashboard exposure | Loopback default; remote requires token auth + TLS + explicit config. |
| Unsigned installer | Code-signing cert required for production distribution; dev builds clearly flagged. |
| MCP/ChatGPT platform limitations | Documented in §8 and `TECHNICAL_DECISIONS.md`; no capability is claimed unverified. |

Full detail: `SECURITY_MODEL.md` and `TECHNICAL_DECISIONS.md`.
