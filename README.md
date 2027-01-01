# AUTONOMOUS-PROJECT-RELAY

> An autonomous AI-assisted software engineering orchestration system targeting **Windows Desktop Application + Web Dashboard** (**NOT** Android or iOS).
> **Current Status (D0 baseline):** shared contracts, the local runtime core, coding agent adapters, autonomy services, the loopback dashboard API and the 9-tool MCP server are implemented. The engineering baseline is stabilized in D0: first-party lint and format checks pass, and the full test suite passes on Windows. Dashboard redesign, agent routing/binding, Electron desktop packaging, Windows installer and real ChatGPT connectivity are **not** implemented. See `docs/D0_BASELINE_STABILIZATION_REPORT.md`.

## What is this?

`AUTONOMOUS-PROJECT-RELAY` (internal codename `relay`) is a local orchestration layer that will allow a planning agent (via MCP, when implemented and connected) to dispatch bounded coding tasks to local coding agents (`claude-code`, `codex`, `gemini-cli`), supervise execution inside an **explicitly authorized project directory**, collect verifiable evidence (sanitized logs, diffs, test results), and return it for review — without granting unrestricted filesystem, shell, or credential access.

## Product Surfaces & Actual Implementation Status

| Surface | Target Platform / Role | Current Status |
| --- | --- | --- |
| Shared Contracts (`packages/contracts`) | `@relay/contracts` — Zod validators, 10 Draft-07 JSON Schemas, authoritative 9-tool `MCP_TOOL_REGISTRY` | Implemented & tested (Phase 0 / 1.1) |
| Local Runtime Core (`apps/local-runtime`) | `@relay/local-runtime` — SQLite (`node:sqlite`), authorization, command policy, process supervisor, task engine, audit log, event bus, startup recovery | Implemented and verified on Windows in D0 (typecheck, build, tests; 2 symlink tests skipped without symlink privilege) |
| Dev Preview Inspector (`server.js`, `public/index.html`) | Local loopback-only repository schema/doc/validator inspector (`127.0.0.1:3000`) | Implemented for dev preview only (**NOT** production runtime, MCP server, or dashboard) |
| Coding Agent Adapters (`packages/agent-adapters`) | `@relay/agent-adapters` — `AgentRegistry`, `TaskExecutionPipeline`, and real CLI adapters (`claude-code`, `codex`, `gemini-cli`) | Implemented and fixture-tested on Windows (D0); real CLIs are not installed on this host |
| RELAY MCP Server (`apps/mcp-server`) | `@relay/mcp-server` — Operational MCP server exposing all 9 canonical tools via `stdio` (default) or loopback-only HTTP | Implemented and tested (Phase 2; lifecycle test passes on Windows after D0) |
| Autonomy & Intelligence (`packages/autonomy`) | `@relay/autonomy` — mode detection, requirement registry, dependency graph, weighted verified progress, independent review, autonomous orchestrator, notifications, loopback API | Implemented & tested (unit + integration with fake adapter/transports); see `docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md` |
| Web Dashboard & Local API (`apps/dashboard`) | `@relay/dashboard` — loopback-only authenticated API + vanilla HTML dashboard | API tested (auth, origin, endpoints); dashboard HTML served but not visually verified |
| Windows Desktop App | Native Electron shell | Not implemented; delivered as a Windows launcher script (`apps/desktop/RelayDesktop.ps1`, not executed in tests) for the dashboard |
| Windows Installer (`.exe`) | Windows 10 / 11 desktop packaging | Not started |

> **Target Platform:** Windows 10 / Windows 11 Desktop Application + Web Dashboard. **NOT** Android, iOS, or macOS.

## Authoritative Package Manager & Commands

**pnpm** (`pnpm-lock.yaml`) is the sole authoritative package manager. Root `package.json` declares `"packageManager": "pnpm@12.31.0"` and `"engines": { "node": ">=22" }`. Verified on Windows with Node `v26.13.0` and pnpm `12.31.0`.

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run test
pnpm run lint
pnpm run format:check
```

To run the development preview repository inspector locally (binds to `127.0.0.1:3000` by default; override only when explicitly needed via `RELAY_PREVIEW_HOST`):

```bash
pnpm start
```

## Repository Layout

```text
AUTONOMOUS-PROJECT-RELAY/
├── package.json                  # pnpm workspace root (packages/*, apps/*)
├── pnpm-lock.yaml                # authoritative lockfile (lockfileVersion 9.0)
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
| [ARCHITECTURE.md](ARCHITECTURE.md) | Component architecture, module boundaries, system context, execution modes (design; see D0 note). |
| [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phased implementation plan (Phase 0–10) with exit criteria. |
| [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) | Authorization, command policy, prompt-injection defense, secrets, threat model. |
| [docs/COMPONENT_INTERFACES.md](docs/COMPONENT_INTERFACES.md) | Typed contracts & canonical 9 MCP tools. |
| [docs/TASK_LIFECYCLE.md](docs/TASK_LIFECYCLE.md) | Task state machine, completion gating, retry/escalation, recovery. |
| [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md) | Technology decisions (`npm`, `node:sqlite`, TypeScript `6.0.3`, trade-offs). |
| [docs/LOCAL_RUNTIME.md](docs/LOCAL_RUNTIME.md) | Local Runtime Core module guide and API boundaries. |
| [docs/REPOSITORY_AUDIT.md](docs/REPOSITORY_AUDIT.md) | Mega Prompt 04 security & integrity audit register. |
| [docs/WINDOWS_COMPATIBILITY.md](docs/WINDOWS_COMPATIBILITY.md) | Honest Linux vs Windows compatibility & verification status matrix. |
| [docs/HTTPS_TLS_CONFIGURATION.md](docs/HTTPS_TLS_CONFIGURATION.md) | Optional loopback HTTPS/TLS setup for Dashboard and MCP HTTP transports. |
| [docs/PHASE0_REPORT.md](docs/PHASE0_REPORT.md) | Phase 0 completion report. |
| [docs/PHASE1_REPORT.md](docs/PHASE1_REPORT.md) | Phase 1 completion report. |
| [docs/MEGA_PROMPT_04_REPORT.md](docs/MEGA_PROMPT_04_REPORT.md) | Phase 1.1 (Mega Prompt 04) hardening report. |
| [docs/AGENT_ADAPTERS.md](docs/AGENT_ADAPTERS.md) | Phase 2 coding agent adapter layer, registry, and execution pipeline. |
| [MCP_SERVER.md](MCP_SERVER.md) | Phase 2 operational MCP server tools, transports, and security. |
| [docs/AGENT_EXECUTION_SECURITY.md](docs/AGENT_EXECUTION_SECURITY.md) | Phase 2 execution security, secret isolation, and completion gate. |
| [docs/MCP_CONNECTION_GUIDE.md](docs/MCP_CONNECTION_GUIDE.md) | Local stdio / loopback HTTP setup and cloud ChatGPT connectivity limits. |
| [docs/PHASE2_TEST_RESULTS.md](docs/PHASE2_TEST_RESULTS.md) | Phase 2 test matrix and stdio smoke test results. |
| [docs/PHASE2_REPORT.md](docs/PHASE2_REPORT.md) | Phase 2 completion report and status labels. |
| [docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md](docs/PROJECT_PLAN_IMPLEMENTATION_REPORT.md) | Status of the `Plan/Project Plan.md` implementation: done, verified, and still open. |
| [docs/MASTER_ARCHITECTURE_AND_REQUIREMENTS.md](docs/MASTER_ARCHITECTURE_AND_REQUIREMENTS.md) | Governing architecture, responsibility boundaries and external integration limits. |
| [docs/MASTER_REQUIREMENT_TRACEABILITY.md](docs/MASTER_REQUIREMENT_TRACEABILITY.md) | Evidence-backed requirement and verification mapping. |
| [docs/MASTER_PROJECT_COMPLETION_TRACKER.md](docs/MASTER_PROJECT_COMPLETION_TRACKER.md) | Current implementation milestone status. |
| [docs/MASTER_TEST_EVIDENCE.md](docs/MASTER_TEST_EVIDENCE.md) | Actual commands and test outcomes. |
| [docs/MASTER_SECURITY_VERIFICATION.md](docs/MASTER_SECURITY_VERIFICATION.md) | Verified security controls and remaining host/external checks. |
| [docs/D0_BASELINE_STABILIZATION_REPORT.md](docs/D0_BASELINE_STABILIZATION_REPORT.md) | D0 baseline stabilization: root causes, fixes, test results, remaining limits. |
| [docs/D0_WINDOWS_COMPATIBILITY_REPORT.md](docs/D0_WINDOWS_COMPATIBILITY_REPORT.md) | Windows process compatibility fix and verification evidence. |
| [docs/D0_CI_AND_QUALITY_REPORT.md](docs/D0_CI_AND_QUALITY_REPORT.md) | CI workflow conversion, lint/format scope and toolchain documentation audit. |
| [docs/FINAL_PRODUCTION_READINESS_AUDIT.md](docs/FINAL_PRODUCTION_READINESS_AUDIT.md) | Evidence-backed final readiness and blocker audit. |
| [docs/CHATGPT_MCP_INTEGRATION_REPORT.md](docs/CHATGPT_MCP_INTEGRATION_REPORT.md) | Local MCP verification and live ChatGPT integration status. |
| [docs/TELEGRAM_INTEGRATION_VERIFICATION.md](docs/TELEGRAM_INTEGRATION_VERIFICATION.md) | Independent notification-channel and Telegram credential status. |
| [docs/THIRD_PARTY_AGENT_INTEGRATION_REPORT.md](docs/THIRD_PARTY_AGENT_INTEGRATION_REPORT.md) | Claude, Codex and Gemini executable and live-integration status. |
| [docs/FINAL_AGENT_ROUTING_SECURITY_REPORT.md](docs/FINAL_AGENT_ROUTING_SECURITY_REPORT.md) | Project binding and fail-closed routing security evidence. |
| [docs/FINAL_DASHBOARD_VERIFICATION_REPORT.md](docs/FINAL_DASHBOARD_VERIFICATION_REPORT.md) | Twelve-section dashboard API and UI verification status. |
| [docs/BACKUP_RESTORE_DISASTER_RECOVERY_REPORT.md](docs/BACKUP_RESTORE_DISASTER_RECOVERY_REPORT.md) | Backup, restore and crash recovery evidence. |
| [docs/WINDOWS_DESKTOP_LIFECYCLE_REPORT.md](docs/WINDOWS_DESKTOP_LIFECYCLE_REPORT.md) | Windows desktop launcher and process lifecycle status. |
| [docs/WINDOWS_INSTALLER_RELEASE_REPORT.md](docs/WINDOWS_INSTALLER_RELEASE_REPORT.md) | Installer and code-signing status. |
| [docs/FINAL_PRODUCTION_READINESS_REPORT.md](docs/FINAL_PRODUCTION_READINESS_REPORT.md) | Consolidated production readiness verdict. |
| [docs/RELEASE_READINESS_CHECKLIST.md](docs/RELEASE_READINESS_CHECKLIST.md) | Release gate checklist. |
| [docs/SQLITE_NATIVE_BINDING_AND_BACKUP_INTEGRITY_REPORT.md](docs/SQLITE_NATIVE_BINDING_AND_BACKUP_INTEGRITY_REPORT.md) | Node22 native binding repair and verified backup/restore evidence. |
| [docs/FINAL_CHATGPT_LIVE_INTEGRATION_REPORT.md](docs/FINAL_CHATGPT_LIVE_INTEGRATION_REPORT.md) | Local MCP evidence and live ChatGPT blocker status. |
| [docs/FINAL_TELEGRAM_LIVE_VERIFICATION_REPORT.md](docs/FINAL_TELEGRAM_LIVE_VERIFICATION_REPORT.md) | Telegram live and notification-channel evidence. |
| [docs/FINAL_LIVE_AGENT_EXECUTION_REPORT.md](docs/FINAL_LIVE_AGENT_EXECUTION_REPORT.md) | Claude, Codex and Gemini live execution evidence. |
| [docs/FINAL_WINDOWS_RELEASE_VERIFICATION_REPORT.md](docs/FINAL_WINDOWS_RELEASE_VERIFICATION_REPORT.md) | Installer and signing verification status. |
| [docs/FINAL_SECURITY_AND_RECOVERY_VERIFICATION.md](docs/FINAL_SECURITY_AND_RECOVERY_VERIFICATION.md) | Final security and recovery audit. |
| [docs/FINAL_100_PERCENT_VERIFICATION_REPORT.md](docs/FINAL_100_PERCENT_VERIFICATION_REPORT.md) | Conservative final 18-area score. |
| [docs/FINAL_USER_ACTION_CHECKLIST.md](docs/FINAL_USER_ACTION_CHECKLIST.md) | Exact external actions required. |
| [docs/ULTIMATE_MISSION_BASELINE.md](docs/ULTIMATE_MISSION_BASELINE.md) | Ultimate mission baseline and protected worktree state. |
| [docs/ULTIMATE_REQUIREMENT_TRACEABILITY.md](docs/ULTIMATE_REQUIREMENT_TRACEABILITY.md) | Ultimate 18-area requirement evidence map. |
| [docs/FINAL_DATABASE_RELIABILITY_REPORT.md](docs/FINAL_DATABASE_RELIABILITY_REPORT.md) | Database integrity and restore evidence. |
| [docs/ULTIMATE_AGENT_INTEGRATION_REPORT.md](docs/ULTIMATE_AGENT_INTEGRATION_REPORT.md) | Claude, Codex, Gemini and custom adapter evidence. |
| [docs/ULTIMATE_CHATGPT_INTEGRATION_REPORT.md](docs/ULTIMATE_CHATGPT_INTEGRATION_REPORT.md) | Local MCP and blocked cloud ChatGPT status. |
| [docs/ULTIMATE_NOTIFICATION_VERIFICATION.md](docs/ULTIMATE_NOTIFICATION_VERIFICATION.md) | Notification channel verification. |
| [docs/ULTIMATE_DASHBOARD_ACCEPTANCE_REPORT.md](docs/ULTIMATE_DASHBOARD_ACCEPTANCE_REPORT.md) | Twelve-section dashboard acceptance. |
| [docs/ULTIMATE_WINDOWS_RELEASE_REPORT.md](docs/ULTIMATE_WINDOWS_RELEASE_REPORT.md) | Windows installer and signing status. |
| [docs/ULTIMATE_SECURITY_AUDIT.md](docs/ULTIMATE_SECURITY_AUDIT.md) | Ultimate security verification. |
| [docs/ULTIMATE_RECOVERY_VERIFICATION_REPORT.md](docs/ULTIMATE_RECOVERY_VERIFICATION_REPORT.md) | Crash and recovery evidence. |
| [docs/ULTIMATE_PERFORMANCE_REPORT.md](docs/ULTIMATE_PERFORMANCE_REPORT.md) | Smoke latency measurements. |
| [docs/ULTIMATE_FINAL_E2E_REPORT.md](docs/ULTIMATE_FINAL_E2E_REPORT.md) | End-to-end acceptance matrix. |
| [docs/ULTIMATE_100_PERCENT_COMPLETION_REPORT.md](docs/ULTIMATE_100_PERCENT_COMPLETION_REPORT.md) | Conservative ultimate completion verdict. |
| [docs/ULTIMATE_USER_ACTION_CHECKLIST.md](docs/ULTIMATE_USER_ACTION_CHECKLIST.md) | Exact remaining user actions. |
| [docs/REPOSITORY_AUDIT_BASELINE.md](docs/REPOSITORY_AUDIT_BASELINE.md) | Repository and remote baseline for CI recovery. |
| [docs/CI_FAILURE_ROOT_CAUSE_REPORT.md](docs/CI_FAILURE_ROOT_CAUSE_REPORT.md) | Cross-platform contracts resolution root cause and repair. |
| [docs/CI_RECOVERY_VERIFICATION_REPORT.md](docs/CI_RECOVERY_VERIFICATION_REPORT.md) | Local CI evidence and remote CI status. |
| [docs/REPOSITORY_WIDE_SOURCE_AUDIT.md](docs/REPOSITORY_WIDE_SOURCE_AUDIT.md) | Repository-wide implementation audit. |
| [docs/REPOSITORY_WIDE_REQUIREMENT_TRACEABILITY.md](docs/REPOSITORY_WIDE_REQUIREMENT_TRACEABILITY.md) | Strict requirement scoring matrix. |
| [docs/SECURITY_AND_RECOVERY_AUDIT.md](docs/SECURITY_AND_RECOVERY_AUDIT.md) | Security and recovery verification. |
| [docs/DASHBOARD_ACCEPTANCE_AUDIT.md](docs/DASHBOARD_ACCEPTANCE_AUDIT.md) | Dashboard API and browser acceptance status. |
| [docs/AGENT_AND_MCP_VERIFICATION_REPORT.md](docs/AGENT_AND_MCP_VERIFICATION_REPORT.md) | MCP and coding-agent verification. |
| [docs/WINDOWS_RELEASE_READINESS_AUDIT.md](docs/WINDOWS_RELEASE_READINESS_AUDIT.md) | Windows packaging and signing status. |
| [docs/FINAL_COMPLETION_RECALCULATION.md](docs/FINAL_COMPLETION_RECALCULATION.md) | Strict evidence-based completion percentage. |
| [docs/MISSION_2027_01_03_BASELINE.md](docs/MISSION_2027_01_03_BASELINE.md) | 2027-01-03 mission baseline and change safety. |
| [docs/PROMPT_DELIVERY_INTEGRITY_AUDIT.md](docs/PROMPT_DELIVERY_INTEGRITY_AUDIT.md) | Prompt queue, dispatch, acknowledgement and recovery evidence. |
| [docs/IMMUTABLE_RECORDS_AUDIT.md](docs/IMMUTABLE_RECORDS_AUDIT.md) | Prompt and execution record immutability evidence. |
| [docs/PROJECT_ROUTING_SECURITY_AUDIT.md](docs/PROJECT_ROUTING_SECURITY_AUDIT.md) | Project-isolated routing security evidence. |
| [docs/COMPLETE_REPOSITORY_AUDIT_2027_01_03.md](docs/COMPLETE_REPOSITORY_AUDIT_2027_01_03.md) | Complete repository source audit. |
| [docs/DASHBOARD_ACCEPTANCE_2027_01_03.md](docs/DASHBOARD_ACCEPTANCE_2027_01_03.md) | Twelve-section dashboard acceptance. |
| [docs/AGENT_ADAPTER_VERIFICATION_2027_01_03.md](docs/AGENT_ADAPTER_VERIFICATION_2027_01_03.md) | Agent adapter and live-provider verification. |
| [docs/NOTIFICATION_ACCEPTANCE_2027_01_03.md](docs/NOTIFICATION_ACCEPTANCE_2027_01_03.md) | Notification channel acceptance. |
| [docs/DATABASE_SECURITY_RECOVERY_AUDIT.md](docs/DATABASE_SECURITY_RECOVERY_AUDIT.md) | Database, security and recovery evidence. |
| [docs/WINDOWS_RELEASE_READINESS_2027_01_03.md](docs/WINDOWS_RELEASE_READINESS_2027_01_03.md) | Windows release readiness. |
| [docs/PERFORMANCE_RELIABILITY_REPORT_2027_01_03.md](docs/PERFORMANCE_RELIABILITY_REPORT_2027_01_03.md) | Performance and reliability smoke evidence. |
| [docs/CURRENT_SYSTEM_STATUS_2027_01_03.md](docs/CURRENT_SYSTEM_STATUS_2027_01_03.md) | Current implementation and blocker status. |
| [docs/CROSS_PLATFORM_CI_VERIFICATION_2027_01_03.md](docs/CROSS_PLATFORM_CI_VERIFICATION_2027_01_03.md) | Local and remote CI evidence. |
| [docs/MASTER_REQUIREMENT_TRACEABILITY_2027_01_03.md](docs/MASTER_REQUIREMENT_TRACEABILITY_2027_01_03.md) | Strict mission requirement matrix. |
| [docs/FINAL_MISSION_COMPLETION_REPORT_2027_01_03.md](docs/FINAL_MISSION_COMPLETION_REPORT_2027_01_03.md) | Final mission verdict and score. |
| [docs/ULTIMATE_PROJECT_ARCHITECTURE.md](docs/ULTIMATE_PROJECT_ARCHITECTURE.md) | Ultimate approved architecture and component responsibilities. |
| [docs/COMPLETE_REPOSITORY_INVENTORY.md](docs/COMPLETE_REPOSITORY_INVENTORY.md) | Complete workspace and operational inventory. |
| [docs/COMPLETE_MODULE_IMPLEMENTATION_STATUS.md](docs/COMPLETE_MODULE_IMPLEMENTATION_STATUS.md) | Module implementation and verification status. |
| [docs/PROJECT_REQUIREMENTS_CATALOG.md](docs/PROJECT_REQUIREMENTS_CATALOG.md) | Requirement category catalog. |
| [docs/PROJECT_ISOLATED_ROUTING_FINAL_AUDIT.md](docs/PROJECT_ISOLATED_ROUTING_FINAL_AUDIT.md) | Project-isolated routing final audit. |
| [docs/PROMPT_DELIVERY_FINAL_VERIFICATION.md](docs/PROMPT_DELIVERY_FINAL_VERIFICATION.md) | Prompt delivery final verification. |
| [docs/IMMUTABLE_RECORDS_FINAL_VERIFICATION.md](docs/IMMUTABLE_RECORDS_FINAL_VERIFICATION.md) | Prompt and execution record immutability. |
| [docs/MCP_INTEGRATION_FINAL_REPORT.md](docs/MCP_INTEGRATION_FINAL_REPORT.md) | MCP integration final status. |
| [docs/AGENT_ADAPTER_FINAL_REPORT.md](docs/AGENT_ADAPTER_FINAL_REPORT.md) | Coding-agent adapter final status. |
| [docs/DASHBOARD_FINAL_ACCEPTANCE.md](docs/DASHBOARD_FINAL_ACCEPTANCE.md) | Dashboard acceptance status. |
| [docs/EXECUTION_AND_RECOVERY_FINAL_AUDIT.md](docs/EXECUTION_AND_RECOVERY_FINAL_AUDIT.md) | Execution and recovery final audit. |
| [docs/SECURITY_FINAL_AUDIT.md](docs/SECURITY_FINAL_AUDIT.md) | Security final audit. |
| [docs/NOTIFICATION_FINAL_ACCEPTANCE.md](docs/NOTIFICATION_FINAL_ACCEPTANCE.md) | Notification final acceptance. |
| [docs/DATABASE_INTEGRITY_FINAL_AUDIT.md](docs/DATABASE_INTEGRITY_FINAL_AUDIT.md) | Database integrity final audit. |
| [docs/WINDOWS_DESKTOP_RELEASE_REPORT.md](docs/WINDOWS_DESKTOP_RELEASE_REPORT.md) | Windows desktop release status. |
| [docs/PERFORMANCE_RELIABILITY_FINAL_REPORT.md](docs/PERFORMANCE_RELIABILITY_FINAL_REPORT.md) | Performance and reliability final report. |
| [docs/CROSS_PLATFORM_CI_FINAL_REPORT.md](docs/CROSS_PLATFORM_CI_FINAL_REPORT.md) | Cross-platform CI final status. |
| [docs/END_TO_END_TEST_REPORT.md](docs/END_TO_END_TEST_REPORT.md) | End-to-end test evidence. |
| [docs/EXTERNAL_DEPENDENCY_STATUS.md](docs/EXTERNAL_DEPENDENCY_STATUS.md) | External dependency and blocker status. |
| [docs/ULTIMATE_PROJECT_COMPLETION_REPORT.md](docs/ULTIMATE_PROJECT_COMPLETION_REPORT.md) | Ultimate project completion report. |
| [docs/PROMPT_DELIVERY_INTEGRITY_AUDIT.md](docs/PROMPT_DELIVERY_INTEGRITY_AUDIT.md) | Prompt delivery lifecycle, acknowledgement and retry evidence. |
| [docs/IMMUTABLE_EXECUTION_RECORDS_AUDIT.md](docs/IMMUTABLE_EXECUTION_RECORDS_AUDIT.md) | Immutable prompt and routing record evidence. |
| [docs/PROJECT_ISOLATED_ROUTING_SECURITY_AUDIT.md](docs/PROJECT_ISOLATED_ROUTING_SECURITY_AUDIT.md) | Project-isolated routing and process-spawn audit. |
| [docs/FULL_DASHBOARD_ACCEPTANCE_REPORT.md](docs/FULL_DASHBOARD_ACCEPTANCE_REPORT.md) | Twelve-section dashboard acceptance status. |
| [docs/MCP_AND_AGENT_ADAPTER_VERIFICATION.md](docs/MCP_AND_AGENT_ADAPTER_VERIFICATION.md) | MCP and agent capability evidence. |
| [docs/NOTIFICATION_SYSTEM_ACCEPTANCE.md](docs/NOTIFICATION_SYSTEM_ACCEPTANCE.md) | Notification and desktop timeout evidence. |
| [docs/DATABASE_AND_RECOVERY_AUDIT.md](docs/DATABASE_AND_RECOVERY_AUDIT.md) | Migration, backup and recovery evidence. |
| [docs/WINDOWS_RELEASE_READINESS.md](docs/WINDOWS_RELEASE_READINESS.md) | Windows release readiness status. |
| [docs/PERFORMANCE_AND_RELIABILITY_REPORT.md](docs/PERFORMANCE_AND_RELIABILITY_REPORT.md) | Reproducible smoke performance evidence. |
| [docs/CROSS_PLATFORM_QUALITY_REPORT.md](docs/CROSS_PLATFORM_QUALITY_REPORT.md) | Windows/Ubuntu quality gate evidence. |
| [docs/FINAL_VERIFIED_COMPLETION_REPORT.md](docs/FINAL_VERIFIED_COMPLETION_REPORT.md) | Strict final mission score and verdict. |

## Not Yet True (Do Not Assume)

- Claude Code and Codex executables are discovered on this host, but live authenticated prompt execution remains not verified. Gemini is not installed; fixture adapters are not live evidence.
- Cloud ChatGPT cannot connect directly to a `localhost` / `stdio` MCP server without a supported bridge/connector configured separately.
- No Electron Desktop App or Windows installer exists yet. The dashboard is a loopback-only local web UI (not React), and the desktop surface is a launcher script.
- Windows toast/sound transports, Telegram live delivery, real coding-agent CLIs, and a real ChatGPT MCP session are not verified on this host.
- Windows runtime tests now pass on Windows (D0). Two symlink tests are skipped when the account lacks `SeCreateSymbolicLinkPrivilege`. NTFS ACL hardening, Job Object termination, DPAPI credential storage, and live toast/sound/Telegram delivery are not verified. Windows `.cmd`/`.bat` shims are refused by the direct launcher; only native `.exe`/`.com` binaries and Node-shebang scripts are launched without a shell.
- No external security audit or certification has been performed.

