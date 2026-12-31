# MEGA PROMPT 04 REPORT — Phase 1.1 Hardening

**Date:** 2026-12-31  
**Scope:** Full repository security, architecture, integrity, and quality hardening (Phase 1.1 only — Phase 2 NOT started).  
**Environment:** Linux (`Linux localhost 4.19.0-gvisor x86_64`), Node.js `v22.24.0`, npm `10.9.9`.  
**Target Platform:** Windows Desktop Application + Web Dashboard (**NOT** Android or iOS).  
**Windows Execution:** `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`.

---

## Executive Summary

Confirmed high- and medium-severity issues from independent source inspection were repaired against the actual codebase with adversarial regression tests and updated documentation. No Phase 2 adapters, operational MCP server, Desktop App, Web Dashboard, Telegram integration, or Windows installer were started.

### Status by Finding

| ID | Summary | Status |
| --- | --- | --- |
| `SEC-001` | Executable basename-only bypass in `CommandExecutionPolicy` | `FIXED_AND_TESTED` |
| `INT-001` | Completion gate bypass & unverified/cross-project evidence in `TaskOrchestrationEngine` | `FIXED_AND_TESTED` |
| `SEC-002` | Caller-trusted `taskId`/`projectId`/`approved` and non-atomic execution claim in `ProcessSupervisor` | `FIXED_AND_TESTED` |
| `CON-001` | Missing authoritative 9-tool MCP registry & draft-07 nullable schema syntax bug | `FIXED_AND_TESTED` |
| `REL-001` | Process-tree termination (POSIX process group verified; Windows Job Object deferred) | `FIXED_NOT_FULLY_VERIFIED` |
| `REL-002` | Automatic startup integrity check, recovery, lifecycle state machine & readiness guards | `FIXED_AND_TESTED` |
| `SEC-003` | UNC/device/drive-relative path and broken-symlink fail-closed checks | `FIXED_AND_TESTED` (Linux; Windows native FS `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`) |
| `SEC-004` | Strict migration sequence validation, POSIX DB `0o600` mode, Migration `v2` | `FIXED_AND_TESTED` |
| `SEC-005` | Dev preview server loopback default, security headers, safe error handlers | `FIXED_AND_TESTED` |
| `DOC-001` | Documentation alignment, audit report, Windows compatibility matrix | `FIXED_AND_TESTED` |

---

## Key Code Changes

- **Config (`apps/local-runtime/src/config/config.ts`):** Added `trustedExecutableDirs` (default `[]`) and `allowUncPaths` (default `false`).
- **Database (`apps/local-runtime/src/database/migrations.ts`, `database.ts`):** Added Migration `v2` (`task_evidence.project_id`, `agent_execution_sessions.executable_sha256`, partial unique index `idx_sessions_unique_active_task`), strict sequential migration validation, error redaction, and POSIX `0o600` file permissions.
- **Authorization (`apps/local-runtime/src/authorization/project-authorization.ts`):** Added `isUncOrDevicePath()`, `isDriveRelativeWindowsPath()`, and fail-closed `lstatSync` broken-symlink detection.
- **Command Policy (`apps/local-runtime/src/policy/command-policy.ts`):** Eliminated basename-only matching; enforced exact canonical `realpath` equality, rejected relative/`..`/UNC/device/drive-relative paths, added `trustedDirs`, `expectedSha256`, and `computeExecutableIdentity()`.
- **Orchestration (`apps/local-runtime/src/orchestration/task-engine.ts`):** Blocked direct `transitionTask(..., Completed)` with private `COMPLETION_GATE_TOKEN`, persisted `project_id` on `task_evidence`, verified ownership + recomputed SHA-256 `content_hash` atomically inside `reviewAndComplete()`, and added readiness guard.
- **Process Supervisor (`apps/local-runtime/src/supervisor/process-supervisor.ts`):** Added DB-backed atomic execution claim checking task existence, `project_id`, `status === 'dispatched'`, active project authorization, and persisted unexpired approval; added pre-spawn SHA-256 re-verification; added `ProcessTreeTerminator` (`posix_process_group` on POSIX, `windows_direct_only` boundary on Windows); added readiness guard and `terminateAll()`.
- **Startup & Recovery (`apps/local-runtime/src/runtime.ts`, `recovery-service.ts`):** Added explicit `RuntimeLifecycleState` machine, automatic startup integrity/FK verification + idempotent recovery, `isProcessAlive()`, and safe `FAILED` cleanup.
- **Contracts (`packages/contracts/`):** Created single authoritative `src/mcp-registry.ts` for all 9 canonical MCP tools, added `ListAuthorizedProjectsSchema.json` and `ListAvailableAgentsSchema.json`, fixed invalid `"null": true` syntax in `SubmitTaskSchema.json` and `GetTaskHistorySchema.json`.
- **Dev Preview Server (`server.js`, `public/index.html`, `metadata.json`):** Defaulted bind host to `127.0.0.1` (`RELAY_PREVIEW_HOST` override), disabled `x-powered-by`, added CSP/nosniff/Referrer-Policy/Permissions-Policy/no-store headers, added safe JSON/413/500 error handlers, and exposed read-only `/api/mcp-tools`.

---

## Verification Matrix

Verified on Linux (`Linux localhost 4.19.0-gvisor x86_64`, Node.js `v22.24.0`, npm `10.9.9`):

- `npm install --no-audit --no-fund`: PASS (up to date, exit 0)
- `npm run build`: PASS (`@relay/contracts` and `@relay/local-runtime` built cleanly; acyclic `dist/index.js` barrel verified via direct Node ESM import)
- `npm run typecheck`: PASS (`@relay/contracts` and `@relay/local-runtime`)
- `npm run lint`: PASS (`eslint .`, 0 errors, 0 warnings)
- `npm run test`: PASS (`39/39` — `20/20` `@relay/contracts` + `19/19` `@relay/local-runtime`, including all Mega Prompt 04 adversarial regression tests)
- `npm run format:check`: PASS (`prettier --check .`)
- Preview server smoke test (`http://127.0.0.1:3000`): PASS (`contractsLoaded: true`, `mcpToolCount: 9`, security headers present, `X-Powered-By` disabled, bad JSON `400`, unknown API `404`, path traversal `404`, `/api/validate` returns `{"valid":true,"data":"queued"}`)
- Windows runtime checks: `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`

Note: Smoke testing caught a circular ESM TDZ `ReferenceError` (`contracts.ts` re-exporting `mcp-registry.ts`). Fixed by removing the re-export from `contracts.ts` and introducing the acyclic `packages/contracts/src/index.ts` barrel entrypoint.

---

## Explicitly Deferred

1. Native Windows Job Object helper for full descendant process-tree termination on Windows.
2. Windows NTFS ACL hardening and DPAPI / Credential Manager secret storage.
3. Kernel-level TOCTOU elimination on executable launch.
4. Phase 2 coding agent adapters (`claude-code`, `codex`, `gemini-cli`).
5. Operational MCP server, Desktop App, Web Dashboard, Telegram notifications, and Windows installer.
