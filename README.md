# AUTONOMOUS-PROJECT-RELAY

> An autonomous AI-assisted software engineering orchestration system targeting **Windows Desktop Application + Web Dashboard** (**NOT** Android or iOS).
> **Current Status: Phase 2 complete — Shared Contracts, Hardened Local Runtime Core, Coding Agent Adapters, and Operational MCP Server (`@relay/contracts`, `@relay/local-runtime`, `@relay/agent-adapters`, `@relay/mcp-server`).** Phase 3+ (Desktop App, Web Dashboard, Telegram, Windows installer, cloud deployment) has **not** started.

## What is this?

`AUTONOMOUS-PROJECT-RELAY` (internal codename `relay`) is a local orchestration layer that will allow a planning agent (via MCP, when implemented and connected) to dispatch bounded coding tasks to local coding agents (`claude-code`, `codex`, `gemini-cli`), supervise execution inside an **explicitly authorized project directory**, collect verifiable evidence (sanitized logs, diffs, test results), and return it for review — without granting unrestricted filesystem, shell, or credential access.

## Product Surfaces & Actual Implementation Status

| Surface | Target Platform / Role | Current Status |
| --- | --- | --- |
| Shared Contracts (`packages/contracts`) | `@relay/contracts` — Zod validators, 10 Draft-07 JSON Schemas, authoritative 9-tool `MCP_TOOL_REGISTRY` | Implemented & tested (Phase 0 / 1.1) |
| Local Runtime Core (`apps/local-runtime`) | `@relay/local-runtime` — SQLite (`node:sqlite` v2), authorization, command policy, process supervisor, task engine, audit log, event bus, startup recovery | Implemented & hardened on Linux (Phase 1 / 1.1); Windows checks `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` |
| Dev Preview Inspector (`server.js`, `public/index.html`) | Local loopback-only repository schema/doc/validator inspector (`127.0.0.1:3000`) | Implemented for dev preview only (**NOT** production runtime, MCP server, or dashboard) |
| Coding Agent Adapters (`packages/agent-adapters`) | `@relay/agent-adapters` — `AgentRegistry`, `TaskExecutionPipeline`, and real CLI adapters (`claude-code`, `codex`, `gemini-cli`) | Implemented & fixture-tested (Phase 2); real CLIs not installed on this Linux host |
| RELAY MCP Server (`apps/mcp-server`) | `@relay/mcp-server` — Operational MCP server exposing all 9 canonical tools via `stdio` (default) or loopback-only HTTP | Implemented & tested (Phase 2) |
| Autonomy & Intelligence (`packages/autonomy`) | `@relay/autonomy` — mode detection, requirement registry, dependency graph, weighted verified progress, independent review, autonomous orchestrator, notifications, loopback API | Implemented & tested (unit + integration with fake adapter/transports); see `docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` |
| Web Dashboard & Local API (`apps/dashboard`) | `@relay/dashboard` — loopback-only authenticated API + vanilla HTML dashboard | API tested (auth, origin, endpoints); dashboard HTML served but not visually verified |
| Windows Desktop App | Native Electron shell | Not implemented; delivered as a Windows launcher script (`apps/desktop/RelayDesktop.ps1`, not executed in tests) for the dashboard |
| Windows Installer (`.exe`) | Windows 10 / 11 desktop packaging | Not started |

> **Target Platform:** Windows 10 / Windows 11 Desktop Application + Web Dashboard. **NOT** Android, iOS, or macOS.

## Authoritative Package Manager & Commands

**npm** (`package-lock.json`) is the sole authoritative package manager.

```bash
npm install --no-audit --no-fund
npm run typecheck
npm run build
npm run lint
npm run test
npm run format:check
```

To run the development preview repository inspector locally (binds to `127.0.0.1:3000` by default; override only when explicitly needed via `RELAY_PREVIEW_HOST`):

```bash
npm start
```

## Repository Layout

```text
AUTONOMOUS-PROJECT-RELAY/
├── package.json                  # npm workspaces root (packages/*, apps/*)
├── package-lock.json             # authoritative lockfile
├── tsconfig.base.json            # reusable strict TypeScript configuration
├── eslint.config.mjs             # ESLint + typescript-eslint
├── .prettierrc.json              # Prettier configuration
├── server.js                     # dev preview inspector ONLY (loopback default)
├── public/index.html             # dev preview UI ONLY
├── packages/contracts/           # @relay/contracts + 9-tool MCP registry + 10 JSON Schemas
├── packages/agent-adapters/      # @relay/agent-adapters (Claude, Codex, Gemini adapters + pipeline)
├── apps/local-runtime/           # @relay/local-runtime (SQLite v3, policy, supervisor, engine, recovery)
├── packages/autonomy/            # @relay/autonomy (mode detection, requirements, review, orchestrator, notifications, API)
├── apps/dashboard/               # @relay/dashboard (local API + web dashboard CLI)
├── apps/desktop/                 # Windows launcher script for the dashboard
├── apps/mcp-server/              # @relay/mcp-server (9-tool MCP server, stdio + loopback HTTP)
├── .env.example                  # documented env var names only (no secrets)
├── docs/                         # architecture, security, audit, Windows compatibility, reports
└── .github/                      # pre-existing engineering governance kit (preserved)
```

## Documentation Index

| Document | Purpose |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Component architecture, module boundaries, system context, execution modes. |
| [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phased implementation plan (Phase 0–10) with exit criteria. |
| [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) | Authorization, command policy, prompt-injection defense, secrets, threat model. |
| [docs/COMPONENT_INTERFACES.md](docs/COMPONENT_INTERFACES.md) | Typed contracts & canonical 9 MCP tools. |
| [docs/TASK_LIFECYCLE.md](docs/TASK_LIFECYCLE.md) | Task state machine, completion gating, retry/escalation, recovery. |
| [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md) | Technology decisions (`npm`, `node:sqlite`, TypeScript `6.0.3`, trade-offs). |
| [docs/LOCAL_RUNTIME.md](docs/LOCAL_RUNTIME.md) | Local Runtime Core module guide and API boundaries. |
| [docs/REPOSITORY_AUDIT.md](docs/REPOSITORY_AUDIT.md) | Mega Prompt 04 security & integrity audit register. |
| [docs/WINDOWS_COMPATIBILITY.md](docs/WINDOWS_COMPATIBILITY.md) | Honest Linux vs Windows compatibility & verification status matrix. |
| [docs/PHASE0_REPORT.md](docs/PHASE0_REPORT.md) | Phase 0 completion report. |
| [docs/PHASE1_REPORT.md](docs/PHASE1_REPORT.md) | Phase 1 completion report. |
| [docs/MEGA_PROMPT_04_REPORT.md](docs/MEGA_PROMPT_04_REPORT.md) | Phase 1.1 (Mega Prompt 04) hardening report. |
| [docs/AGENT_ADAPTERS.md](docs/AGENT_ADAPTERS.md) | Phase 2 coding agent adapter layer, registry, and execution pipeline. |
| [docs/MCP_SERVER.md](docs/MCP_SERVER.md) | Phase 2 operational MCP server tools, transports, and security. |
| [docs/AGENT_EXECUTION_SECURITY.md](docs/AGENT_EXECUTION_SECURITY.md) | Phase 2 execution security, secret isolation, and completion gate. |
| [docs/MCP_CONNECTION_GUIDE.md](docs/MCP_CONNECTION_GUIDE.md) | Local stdio / loopback HTTP setup and cloud ChatGPT connectivity limits. |
| [docs/PHASE2_TEST_RESULTS.md](docs/PHASE2_TEST_RESULTS.md) | Phase 2 test matrix and stdio smoke test results. |
| [docs/PHASE2_REPORT.md](docs/PHASE2_REPORT.md) | Phase 2 completion report and status labels. |
| [docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md](docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md) | Status of the `Plan/Project Plan.md` implementation: done, verified, and still open. |

## Not Yet True (Do Not Assume)

- Real Claude Code (`claude`), OpenAI Codex (`codex`), and Gemini (`gemini`) CLI invocations are **not verified** on this host because those CLIs are not installed here (fixture-tested only).
- Cloud ChatGPT cannot connect directly to a `localhost` / `stdio` MCP server without a supported bridge/connector configured separately.
- No Electron Desktop App or Windows installer exists yet. The dashboard is a loopback-only local web UI (not React), and the desktop surface is a launcher script.
- Windows toast/sound transports, Telegram live delivery, real coding-agent CLIs, and a real ChatGPT MCP session are not verified on this host.
- Windows runtime execution, NTFS ACLs, Job Object termination, and DPAPI secret storage are `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`.
- No external security audit or certification has been performed.

