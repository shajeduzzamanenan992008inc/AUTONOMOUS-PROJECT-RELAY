# Windows Compatibility Matrix & Verification Status

**Target Product Platform:** Windows Desktop Application + Web Dashboard (NOT Android or iOS)
**D0 Verification Host:** Windows (`win32`), Node.js `v26.13.0`, pnpm `12.31.0`
**Earlier matrix host:** Linux (`Linux localhost 4.19.0-gvisor x86_64`, Node.js `v22.24.0`, npm `10.9.9`) — historical; superseded by the D0 verification below.

> D0 evidence: see `docs/D0_WINDOWS_COMPATIBILITY_REPORT.md` and `docs/D0_BASELINE_STABILIZATION_REPORT.md`.
> Nothing is claimed as verified unless it was executed and its output is recorded there.

## D0 Verification Summary

| Check | Command | Result on Windows |
| --- | --- | --- |
| Typecheck | `pnpm run typecheck` | PASS (exit 0) |
| Build | `pnpm run build` | PASS (exit 0) |
| Root tests | `pnpm run test` | PASS (exit 0): 20 + 22 (2 skipped) + 6 + 9 + 4 tests |
| First-party lint | `pnpm run lint` | PASS (exit 0) |
| First-party format | `pnpm run format:check` | PASS (exit 0) |

## Capability Matrix (D0 baseline)

| Capability | Current Implementation | Status on Windows | Notes / Limitations |
| --- | --- | --- | --- |
| Workspace & tooling (`pnpm`) | pnpm workspace, `pnpm-lock.yaml` (lockfile v9.0), `packageManager: pnpm@12.31.0`, `engines.node >=22` | VERIFIED | Root scripts use pnpm; no npm lockfile exists. |
| Shared Contracts & Zod | `@relay/contracts`, Draft-07 JSON Schemas, 9-tool registry | VERIFIED (20 tests pass) | Vendored Zod sources under `packages/contracts/zod` are excluded from lint/format. |
| SQLite persistence | Built-in `node:sqlite` (`DatabaseSync`), WAL mode, foreign keys, migrations v1–v3 | VERIFIED (runtime tests pass) | Windows-specific WAL/antivirus behavior is not stress-tested. |
| DB file permissions | `fs.chmodSync(dbPath, 0o600)` only on non-Windows | NOT IMPLEMENTED | NTFS ACL hardening is not implemented. |
| Path normalization & containment | `path.resolve()`, `path.relative()`, case-insensitive comparison on Windows | VERIFIED by unit/integration tests | Short 8.3 names, junctions and NTFS ADS are not exhaustively tested. |
| UNC / device / drive-relative paths | Pattern checks fail closed (`allowUncPaths: false`) | VERIFIED by test (symlink-dependent test skipped) | The combined SEC-003 test is skipped when the account cannot create symlinks; it passed on Linux in earlier work. |
| Symlink / junction checks | `lstatSync` + `realpathSync.native` checks | PARTIAL | 2 symlink tests skipped on this Windows host (`canCreateSymlinks()` returned false: no `SeCreateSymbolicLinkPrivilege`). |
| Executable identity & allowlist | Canonical realpath match, `trustedDirs`, optional `expectedSha256`, shell-wrapper blocklist | VERIFIED by tests | Pre-spawn SHA-256 re-check reduces the TOCTOU window; it does not eliminate it. |
| Process spawning (direct launch) | `shell:false`, `windowsHide:true`, allowlisted env; D0 helper starts `.exe`/`.com` directly and Node-shebang scripts through `process.execPath`; `.cmd`/`.bat` shims fail closed | VERIFIED (adapter + MCP lifecycle tests pass) | Batch shims are refused because launching them needs `cmd.exe`. Real vendor CLIs (often `.cmd` shims) are not installed or verified on this host. |
| Process-tree termination | Windows: `taskkill /T` then `/F` with exit verification; POSIX: process group | VERIFIED by tests (timeout, cancellation, descendant termination) | Job Objects are not used. |
| Crash / restart recovery | Startup recovery, `isProcessAlive(pid)` probe, idempotent report | VERIFIED by tests | PID reuse edge cases are not exhaustively tested. |
| Secret storage (DPAPI / Credential Manager) | `windows-sqlite-secret-store.ts` exists but is not exported or wired; insecure XOR file fallback removed in D0 | NOT VERIFIED / NOT WIRED | DPAPI via keytar has not been verified. Telegram token is read from env only. |
| Windows toast / sound transports | PowerShell-based notifier/sound in `packages/autonomy` | NOT VERIFIED LIVE | Tests use injected fake transports. |
| Desktop launcher (`apps/desktop/RelayDesktop.ps1`) | Starts dashboard API, waits for `/health`, opens Edge app window | NOT EXECUTED IN D0 | The script was not run (it opens a GUI window). |
| Electron desktop app / installer | None | NOT IMPLEMENTED | Desktop surface is the PowerShell launcher only. |
| Dev preview server (`server.js`) | Loopback `127.0.0.1:3000` default (`RELAY_PREVIEW_HOST` override) | NOT RE-VERIFIED IN D0 | Development preview inspector only, not the production runtime. |
