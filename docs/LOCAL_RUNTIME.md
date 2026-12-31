# AUTONOMOUS-PROJECT-RELAY — Local Runtime Core (`@relay/local-runtime`)

> Status: IMPLEMENTED & HARDENED (Phase 1.1, v0.1.0)
> Headless Node.js 22+ TypeScript runtime core located in `apps/local-runtime/`.
> Independent of Electron, React, HTTP servers, MCP servers, and agent-specific adapters.
> See [docs/REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md) and [docs/WINDOWS_COMPATIBILITY.md](WINDOWS_COMPATIBILITY.md).

## Module layout

```text
apps/local-runtime/src/
├── config/config.ts                        # RuntimeConfig defaults (trustedExecutableDirs, allowUncPaths)
├── database/
│   ├── database.ts                         # node:sqlite DatabaseSync wrapper (WAL, FK, tx, integrity, chmod 0o600)
│   ├── ids.ts                              # Stable prefixed IDs, UTC ISO timestamps, SHA-256
│   └── migrations.ts                       # Sequential versioned migrations (v1: 10 tables, v2: hardening/claims)
├── events/
│   ├── audit-log.ts                        # Append-only audit_events repository
│   └── event-bus.ts                        # Persistable typed internal RuntimeEventBus
├── authorization/
│   └── project-authorization.ts            # Explicit consent-gated path authorization (UNC/device/symlink checks)
├── policy/
│   └── command-policy.ts                   # Canonical realpath + optional SHA-256/trustedDirs CommandExecutionPolicy
├── execution/
│   ├── sanitizer.ts                        # Output stripping, secret redaction, byte capping
│   └── acceptance.ts                       # Evidence-gated evaluator for all 7 criterion kinds
├── supervisor/
│   └── process-supervisor.ts               # DB-claimed child_process.spawn supervisor + ProcessTreeTerminator
├── orchestration/
│   ├── state-machine.ts                    # Authoritative TaskStatus transition table
│   └── task-engine.ts                      # Single-writer TaskOrchestrationEngine + COMPLETION_GATE_TOKEN
├── recovery/
│   └── recovery-service.ts                 # Idempotent restart reconciliation + isProcessAlive()
├── runtime.ts                              # createLocalRuntime() with RuntimeLifecycleState readiness guards
└── index.ts                                # Public barrel exports
```

## SQLite persistence (`node:sqlite`)

Uses Node.js 22 built-in `node:sqlite` (`DatabaseSync`) — zero native compilation (`node-gyp`) required on Windows or Linux.

- `PRAGMA foreign_keys = ON` always enabled.
- `PRAGMA journal_mode = WAL` enabled for file-backed databases.
- `PRAGMA busy_timeout = 5000`.
- POSIX file-backed databases are `chmod`ded to `0o600` (Windows NTFS ACLs deferred).
- `schema_migrations` validates sequential, non-duplicate migration versions transactionally (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`).
- Startup automatically runs `integrityCheck()` and `foreignKeyCheck()`, failing closed on error.

### Schema (Migrations v1 & v2)

Tables: `projects`, `project_authorizations`, `workflows`, `tasks`, `workflow_steps`, `execution_events`, `task_evidence`, `agent_execution_sessions`, `approval_requests`, `audit_events`.

Migration `v2` (`hardening_integrity_and_claims`) adds:
- `task_evidence.project_id` (backfilled + indexed) for strict cross-project ownership checks.
- `agent_execution_sessions.executable_sha256` for binary identity auditability.
- Partial unique index `idx_sessions_unique_active_task` on `agent_execution_sessions(task_id) WHERE status IN ('starting', 'running')`.

No raw secrets are stored in any table.

## Internal API & Lifecycle

Create an instance with `createLocalRuntime({ config, commandTemplates, autoMigrate, autoRecover, processTreeTerminator })`.

Lifecycle states: `INITIALIZE` → `DATABASE_READY` → `MIGRATIONS_VERIFIED` → `POLICY_READY` → `AUTHORIZATION_READY` → `RECOVERY_EXECUTED` → `RUNTIME_READY` (or `FAILED` / `CLOSED`). Task creation, dispatch, and process execution are rejected until `RUNTIME_READY`.

- `authorization`: `registerProject`, `listProjects`, `getProject`, `getActiveAuthorization`, `revokeProject`, `verifyAccess`
- `policy`: `registerTemplate`, `getTemplate`, `listTemplates`, `evaluate`, `computeExecutableIdentity`
- `supervisor`: `execute`, `terminateTask`, `terminateAll`, `getTerminationStrategy`, `getActiveSessions`, `isTaskRunning`, `listSessionsForTask`, `getSession`
- `engine`: `createTask`, `getTask`, `listTasks`, `transitionTask`, `evaluateQueuedTask`, `createApprovalRequest`, `approveTask`, `denyApproval`, `recordEvidence`, `getLatestEvidence`, `reviewAndComplete`, `failTask`, `cancelTask`, `createWorkflow`, `getWorkflow`, `listWorkflows`
- `events`: `emit`, `subscribe`, `list`
- `auditLog`: `record`, `list`
- `recovery`: `recover`, `getLastReport`
- `database`: `migrate`, `getSchemaVersion`, `transaction`, `integrityCheck`, `foreignKeyCheck`, `close`

## Honest limitations (Phase 1.1)

- `node:sqlite` emits Node 22's `ExperimentalWarning: SQLite is an experimental feature`.
- Verified on Linux (`v22.24.0`); Windows runtime checks are `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`.
- Pre-spawn executable SHA-256 re-verification reduces TOCTOU risk in user space but does not eliminate OS kernel-level TOCTOU.
- Process-tree termination uses POSIX process groups (`detached: true` + `process.kill(-pid, signal)`) on Linux/POSIX; Windows currently uses direct-child termination only (`windows_direct_only`) until a native Job Object helper is built and verified on Windows.
- No coding agent adapters (`claude-code`, `codex`, `gemini-cli`), operational MCP server, Desktop UI, Web Dashboard, OS credential store, or remote networking are implemented in Phase 1.1.
