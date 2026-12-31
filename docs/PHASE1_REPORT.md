# Phase 1 — Local Runtime Core Report

> Status: COMPLETE (v0.1.0) · Scope: Phase 1
> The headless Local Runtime Core (`@relay/local-runtime`) has been implemented in
> `apps/local-runtime/` and verified across all quality checks (30/30 tests passing:
> 18 contract tests + 12 runtime unit/security/integration tests).

## 1. Actual directory structure added

```text
apps/local-runtime/
├── package.json
├── tsconfig.json
├── tsconfig.typecheck.json
├── dist/                                   # Compiled JS + .d.ts + source maps
├── src/
│   ├── config/config.ts
│   ├── database/{database.ts,ids.ts,migrations.ts}
│   ├── events/{audit-log.ts,event-bus.ts}
│   ├── authorization/project-authorization.ts
│   ├── policy/command-policy.ts
│   ├── execution/{sanitizer.ts,acceptance.ts}
│   ├── supervisor/process-supervisor.ts
│   ├── orchestration/{state-machine.ts,task-engine.ts}
│   ├── recovery/recovery-service.ts
│   ├── runtime.ts
│   └── index.ts
└── tests/
    └── local-runtime.test.ts
```

## 2. Files created and modified

- **Created:** `apps/local-runtime/` (package config, tsconfigs, 15 TypeScript source files, 1 comprehensive test file), `docs/LOCAL_RUNTIME.md`, `docs/PHASE1_REPORT.md`.
- **Modified:** `package.json` (added `"apps/*"` workspace + chained `build`/`typecheck`/`test` scripts + `@types/node@22.20.8`), `packages/contracts/package.json` (pointed `main`/`types`/`exports` to `dist/contracts.{js,d.ts}` for cross-workspace ESM imports), `eslint.config.mjs` (added `apps/local-runtime/{src,tests}/**/*.ts`), `docs/ARCHITECTURE.md`, `docs/SECURITY_MODEL.md`, `docs/IMPLEMENTATION_ROADMAP.md`.
- **Untouched:** `.github/` governance kit, `packages/contracts/src/` logic and schemas, `server.js`, `public/index.html`.

## 3. Database schema & migrations

Implemented with Node.js 22 built-in `node:sqlite` (`DatabaseSync`), WAL mode (for file DBs), `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, transactional migrations (`schema_migrations`), `integrityCheck()`, and `foreignKeyCheck()`.

Migration `v1` (`initial_schema`) creates all 10 required tables and 13 indexes:
`projects`, `project_authorizations`, `workflows`, `tasks`, `workflow_steps`, `execution_events`,
`task_evidence`, `agent_execution_sessions`, `approval_requests`, `audit_events`.

## 4. Authorization, command policy, supervisor, orchestration, and recovery

- **Authorization (`ProjectAuthorizationService`):** explicit consent required (`consentConfirmed: true`), canonical `realpathSync` resolution, `path.relative()` containment (defeats sibling-prefix bypass), traversal (`..`), NUL, root/system dir, runtime install dir, and symlink escape rejection, plus revocation and full audit logging.
- **Command policy (`CommandExecutionPolicy`):** deny-by-default allowlist templates, refuses shell wrappers (`sh`, `bash`, `cmd.exe`, `powershell`, `pwsh`), rejects metacharacters (`;`, `&&`, `||`, `|`, `>`, `<`, `` ` ``, `$(`, `\0`, `\r`, `\n`), `--` injection, `cd` traversal, `..`, out-of-scope absolute paths, filters environment variables by allowlist + secret-name deny regex, clamps timeouts, gates `destructive`/`push` on explicit approval, audits every decision.
- **Process supervisor (`ProcessSupervisor`):** direct `spawn(..., { shell: false, windowsHide: true })`, policy check before every spawn, per-task and per-project duplicate execution prevention, capped & sanitized stdout/stderr capture with secret redaction and injection marker detection, timeout enforcement with `SIGTERM` → bounded `SIGKILL` escalation, graceful `terminateTask()`, persistent `agent_execution_sessions`.
- **Task orchestration (`TaskOrchestrationEngine` + `state-machine.ts`):** single authoritative transition table matching `docs/TASK_LIFECYCLE.md` §1, uses `@relay/contracts` types & `zNewTask` validation, DAG cycle detection, dependency blocking/unblocking, approval request/grant/deny flow, SHA-256 content-hashed evidence recording, evidence-gated completion across all 7 `AcceptanceCriterionKind` evaluators, bounded retries & escalation, cancellation, workflow progress tracking.
- **Recovery (`RecoveryService`):** detects open execution sessions & mid-flight tasks across restart, marks open sessions `interrupted` without touching unrelated system processes, emits `recovery_initiated`, requeues safe (`read`/`write`) interrupted tasks within retry budget, **never** auto-retries `destructive`/`push` tasks (escalates instead), preserves `created`/`queued`/`blocked_waiting_deps`/`awaiting_approval` tasks.

## 5. Quality check results & exit codes

| Check | Command | Exit Code | Result |
|---|---|---|---|
| Install | `npm install --no-audit --no-fund` | `0` | Clean npm workspace, `package-lock.json` consistent |
| Typecheck | `npm run typecheck` | `0` | 0 errors (`@relay/contracts` + `@relay/local-runtime`, `src` + `tests`) |
| Build | `npm run build` | `0` | 0 errors (`@relay/contracts` + `@relay/local-runtime` -> `dist/`) |
| Lint | `npm run lint` | `0` | `eslint .` — 0 errors, 0 warnings |
| Tests | `npm run test` | `0` | `@relay/contracts`: 18/18 passed · `@relay/local-runtime`: 12/12 passed (**30/30 total**) |
| Format check | `npm run format:check` | `0` | `prettier --check .` — all matched files formatted |

## 6. Known limitations & untested behaviors

- Executed on Linux (Node v22.24.0); **Windows 10/11 behaviors** (NTFS junctions, drive-letter casing, Windows process-tree termination semantics) have **not** been tested on a Windows host yet.
- `node:sqlite` prints Node 22's `ExperimentalWarning`.
- No git diff collector, test-result parser, OS credential store (`keytar`), coding-agent adapters, MCP server, Desktop App, or Web Dashboard are implemented yet.
- No external blockers remain for Phase 1.

## 7. Recommended next phase

**Phase 2 — Coding Agent Adapters** (`packages/adapters`): define `CodingAgentAdapter`, capability probing, and adapters for installed local CLIs (`claude-code`, `codex`, `gemini-cli`) integrated with `ProcessSupervisor` and `CommandExecutionPolicy`.
