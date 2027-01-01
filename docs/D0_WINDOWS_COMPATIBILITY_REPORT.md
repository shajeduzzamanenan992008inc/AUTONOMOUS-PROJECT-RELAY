# D0 Windows Compatibility Report

**Scope:** D0-A — Windows process compatibility for agent-adapter and MCP lifecycle fixtures.
**Host:** Windows (`win32`), Node `v26.13.0`, pnpm `12.31.0`.
**Status:** **DONE_VERIFIED** on Windows; POSIX live run not available on this host.

---

## 1. Original problem

From the D0 mission and the earlier architecture audit (verified again before changes):

- `pnpm --filter @relay/agent-adapters run test`: **6 failed (6)**.
- `pnpm --filter @relay/mcp-server run test`: **1 failed, 3 passed (4)** — the full MCP lifecycle test.
- Example failure: `expected 'failed' to be 'blocked'`.

The fixture scripts in both test files are created by `writeExecutableScript()` as extensionless files whose content starts with `#!/usr/bin/env node`, with mode `0o755`.

## 2. Root cause

`ProcessSupervisor` and `probeVersionSafe()` started executables with `child_process.spawn` / `execFile` and `shell: false`.

- On POSIX, the kernel reads the `#!` line and starts the Node interpreter.
- On Windows, there is no shebang support. `CreateProcess` cannot start an extensionless text file, so the spawn failed and the session ended as `failed` instead of reaching the intended behavior.
- Enabling `shell: true` would fix the symptom but would expose argv to `cmd.exe` parsing, which is prohibited by the project's security rules (prompt text can contain `;`, `&`, `$()`, etc.).
- A second Windows gap: `findExecutableOnPath()` only tried `PATHEXT` extensions (`.EXE`, `.CMD`, ...) and never tried the exact extensionless name, so PATH discovery failed for these fixtures.

## 3. Implementation

### New helper: `apps/local-runtime/src/execution/direct-executable.ts`

Exported from `@relay/local-runtime`:
- `resolveDirectExecutableLaunch(executablePath, args, options?)`
- `UnsupportedWindowsExecutableError`

Behavior:

| Platform | Executable form | Launch plan |
| --- | --- | --- |
| POSIX (any non-win32) | any authorized file | `{ command: executablePath, args: [...args], mode: "direct" }` — kernel handles shebang |
| Windows | `.exe` / `.com` | `{ command: executablePath, args: [...args], mode: "direct" }` |
| Windows | Node shebang (`#!/usr/bin/env node`, `#!/usr/bin/node`, `#!node`, optional `env -S` flags) | `{ command: process.execPath, args: [executablePath, ...args], mode: "node-shebang" }` |
| Windows | `.cmd` / `.bat` | Throws `UnsupportedWindowsExecutableError` — using these requires `cmd.exe`; fail closed |
| Windows | any other script / missing shebang | Throws `UnsupportedWindowsExecutableError` |

Safety properties:
- Rejects relative paths, empty paths and NUL bytes.
- Never uses a shell.
- Argument array is copied element-by-element; boundaries and content are preserved (including spaces, `;`, `$()`).
- Shebang probe reads at most the first 256 bytes of the file.
- The helper does not bypass policy: `ProcessSupervisor` still evaluates the command template, exact realpath allowlist, SHA-256 identity, pre-spawn hash re-check, project authorization, approval gate and env allowlist on the script path. The helper only chooses how the already-authorized file is started.

### Integration points

1. `apps/local-runtime/src/supervisor/process-supervisor.ts`
   - `spawn(resolvedExecutable, [...request.args], ...)` replaced by:
     `const launch = resolveDirectExecutableLaunch(resolvedExecutable, request.args);`
     `spawn(launch.command, launch.args, { shell: false, ... })`.
   - `shell: false`, `windowsHide: true`, `detached` behavior unchanged.
   - Spawn audit detail includes `mode=direct|node-shebang`.
   - Existing spawn error handling persists the failed session and records the audit/event.
2. `packages/agent-adapters/src/types.ts`
   - `probeVersionSafe()` uses the same helper before `execFileAsync`, so `claude --version` style probes work on Windows fixtures with `shell: false`.
   - `findExecutableOnPath()` on Windows tries `PATHEXT` candidates first, then the exact name (for extensionless Node-shebang scripts). POSIX behavior is unchanged.
3. `packages/agent-adapters/tests/agent-adapters.test.ts`
   - Cancellation test no longer relies on a fixed 120 ms sleep. It polls `runtime.supervisor.isTaskRunning(cancelTask.id)` (bounded, 25 ms intervals) and asserts the process is active before calling `terminateTask()`. Assertions on `terminated === true` and cancelled status are unchanged/strengthened.

### Process lifecycle semantics preserved

- Timeout: `timed_out` with `errorKind: "timeout"`.
- Cancellation: `terminated` → `cancelled` with `errorKind: "cancelled"`.
- Exit codes, signals, stdout/stderr collection, truncation and redaction are unchanged.
- Windows tree termination still uses `taskkill /T` then `/F` with actual-exit verification (no change in D0).
- POSIX process-group termination is unchanged.

## 4. Regression tests added

In `apps/local-runtime/tests/local-runtime.test.ts`, `describe("D0-A: cross-platform direct executable launch")` — 5 new tests:

1. Native `.exe` stays direct on Windows and POSIX; argument boundaries preserved.
2. Node-shebang script on Windows resolves to `nodeExecutable + [scriptPath, ...args]`; argv untouched; on Darwin it stays direct.
3. Windows `.cmd` shim, plain non-Node script, and `#!/bin/sh` script all fail closed with `UnsupportedWindowsExecutableError` / `Direct launch not supported`.
4. Relative paths and NUL bytes are rejected.
5. Real end-to-end spawn through `ProcessSupervisor` of a Node-shebang fixture with an argument containing `;` and `$(id)`:
   - status `completed`, exit code `0`;
   - session `executableSha256` is a 64-hex digest of the script;
   - fixture receives exact argv `["-p", prompt, "json"]` (no shell interpretation);
   - child `cwd` realpath equals the authorized project directory.

Existing suites also re-exercised the original failures:
- `packages/agent-adapters/tests/agent-adapters.test.ts` (6 tests) — probes, all 3 adapters, timeout/cancellation/truncation, duplicate guard, pipeline.
- `apps/mcp-server/tests/mcp-server.test.ts` (4 tests) — full MCP lifecycle and transport security.

## 5. Commands and actual results

| Command | Exit code | Counts |
| --- | --- | --- |
| `pnpm --filter @relay/local-runtime run test` | 0 | 22 passed, 2 skipped (24) |
| `pnpm --filter @relay/agent-adapters run test` | 0 | 6 passed (6) |
| `pnpm --filter @relay/mcp-server run test` | 0 | 4 passed (4) |
| `pnpm run typecheck` | 0 | PASS |
| `pnpm run build` | 0 | PASS |
| `pnpm run test` | 0 | all 5 suites pass |

The 2 skipped local-runtime tests are the symlink-capability tests (`it.skipIf(!canCreateSymlinks())`, lines 212 and 795). `canCreateSymlinks()` returned false on this Windows account because it lacks `SeCreateSymbolicLinkPrivilege`.

## 6. Before / after

| Test suite | Before | After |
| --- | --- | --- |
| `@relay/agent-adapters` | 6 failed | 6 passed |
| `@relay/mcp-server` | 1 failed, 3 passed | 4 passed |
| `@relay/local-runtime` | 17 passed, 2 skipped | 22 passed, 2 skipped |
| Root `pnpm run test` | exit 1 (stopped at agent-adapters) | exit 0 |

## 7. Security implications

- No global shell enablement. Every spawn path keeps `shell: false`.
- Windows `.cmd`/`.bat` shims are refused rather than run through `cmd.exe` with untrusted arguments.
- The allowlisted path and SHA-256 are still the script file; `process.execPath` is a fixed trusted runtime, not attacker-controlled input.
- Error messages for unsupported files are explicit and do not expose environment values.
- No change to authorization, approval, audit, environment filtering, output redaction or truncation.
- Residual limitation: a local attacker who can modify `process.execPath` or the Node installation can affect execution; this is outside the threat model and unchanged from before.

## 8. Limitations / not verified

1. **POSIX live execution was not run in D0** — this host is Windows. POSIX behavior is unchanged at the code level (`resolveDirectExecutableLaunch` returns the original executable/args) and covered by platform-simulated unit tests. The converted CI workflow runs `ubuntu-latest` to cover this when executed remotely.
2. **Real vendor CLIs** (`claude`, `codex`, `gemini`) are not installed on this host, so real CLI invocation on Windows (including npm-style `.cmd` shims) is not verified. `.cmd`/`.bat` are intentionally rejected by the launcher; a native `.exe` or Node script is required.
3. **Node version:** verified with Node `v26.13.0`; CI targets Node `22.x`. The exact Node 22 behavior was not executed locally.
4. **Taskkill tree termination** was exercised by existing Windows tests (timeout, cancellation, descendant termination), but native Job Object containment is still not implemented.

## 9. Source references

- `apps/local-runtime/src/execution/direct-executable.ts`
- `apps/local-runtime/src/supervisor/process-supervisor.ts` (spawn section, around line 495)
- `packages/agent-adapters/src/types.ts` (`findExecutableOnPath`, `probeVersionSafe`)
- `apps/local-runtime/tests/local-runtime.test.ts` (D0-A describe block)
- `packages/agent-adapters/tests/agent-adapters.test.ts` (cancellation wait)
- `docs/WINDOWS_COMPATIBILITY.md` (updated matrix)
