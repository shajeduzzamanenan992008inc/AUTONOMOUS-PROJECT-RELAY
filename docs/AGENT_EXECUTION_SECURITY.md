# Agent Execution Security

Phase 2 integrates external coding agent CLIs strictly inside the hardened Phase 1.1 Local Runtime security boundaries. No policy check, authorization boundary, or completion gate was weakened.

## Threat Controls

### 1. Shell-Free Subprocess Execution
- Both version probing (`probeVersionSafe`) and task execution (`ProcessSupervisor.execute`) use `shell: false` and `windowsHide: true`.
- `collectGitDiff()` runs `execFile("git", [...], { shell: false, windowsHide: true, timeout: 10_000 })`.
- No shell wrappers (`sh`, `bash`, `cmd.exe`, `powershell.exe`, `pwsh`) are registered or allowed.

### 2. Canonical Executable Identity & Path Confinement
- `findExecutableOnPath()` rejects relative override paths and NUL bytes, resolving candidates via `fs.realpathSync`.
- `CommandExecutionPolicy` enforces exact canonical realpath equality, `..` traversal rejection, and trusted directory checks when configured.
- `ProcessSupervisor` re-computes executable SHA-256 immediately before `spawn()` to reduce TOCTOU risk.
- Working directories must pass `ProjectAuthorizationService.verifyAccess()` against an active, explicitly consented project record.

### 3. Opaque Prompt Isolation
- `CommandTemplate.promptArgIndices` allows multi-line natural language prompts **only** at explicit argument indices (`[1]` for `claude`/`gemini`, `[4]` for `codex`).
- Prompt arguments still reject NUL bytes, are sanitized by `sanitizeUntrustedOutput()`, and are bounded to 64 KiB UTF-8.
- All other CLI arguments remain subject to strict metacharacter denial and exact `allowedArgPatterns` matching.

### 4. Secret Isolation & Output Redaction
- `BaseCliAgentAdapter.probe()` checks only `Boolean(env[key]?.trim())` — secret values are never logged or returned.
- `CommandTemplate.inheritedSecretEnvKeys` injects approved provider keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`) strictly into the `child_process.spawn` environment immediately before execution. They are **never** copied into `policy.sanitizedEnv`, SQLite (`agent_execution_sessions`, `execution_events`, `audit_log`), or MCP responses.
- `sanitizeUntrustedOutput()` strips ANSI/control/zero-width characters and redacts `Bearer` tokens, `api_key`/`token`/`secret`/`password` assignments, `sk-...` (including `sk-ant-api03-` and `sk-proj-`), `AIza...` Google keys, and PEM private keys before storing evidence or returning MCP payloads.

### 5. Approval Gating & Duplicate Execution Prevention
- Tasks with `riskLevel` of `destructive` or `push` pause in `awaiting_approval` and emit `task.approval_required`.
- `ProcessSupervisor` verifies DB-persisted approval records rather than trusting caller booleans.
- Duplicate concurrent execution for the same task is blocked by both in-memory tracking and the SQLite unique active session constraint.

### 6. Authoritative Completion Gate
- Agent exit code `0` **never** marks a task `completed`.
- `TaskExecutionPipeline` always transitions `running -> collecting_evidence -> reviewing`, records integrity-hashed evidence, and calls `engine.reviewAndComplete()`. If any declared acceptance criterion fails, the task transitions to `failed`/`escalated` rather than `completed`.

### 7. Honest Remaining Limitations
- Full OS-level sandboxing of third-party agent CLIs relies on the CLI's own sandbox flags (e.g., Codex `--sandbox read-only` / `workspace-write`) and OS account permissions; RELAY does not ship a kernel sandbox driver.
- Windows NTFS ACL verification, DPAPI secret storage, and Job Object process-tree termination remain `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`.
- Real provider API authentication validity cannot be confirmed without making a remote API request.
