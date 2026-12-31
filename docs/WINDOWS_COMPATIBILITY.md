# Windows Compatibility Matrix & Verification Status

**Target Product Platform:** Windows Desktop Application + Web Dashboard (NOT Android or iOS)  
**Current Verification Host:** Linux (`Linux localhost 4.19.0-gvisor x86_64`, Node.js `v22.24.0`, npm `10.9.9`)  
**Windows Test Execution Status:** `NOT RUN — WINDOWS ENVIRONMENT REQUIRED`

> No Windows-specific filesystem, NTFS, ACL, Job Object, or DPAPI behavior is claimed as verified on Linux.

---

## Capability Status Matrix

| Capability | Current Implementation | Linux Status | Windows Status | Notes / Limitations |
| --- | --- | --- | --- | --- |
| Workspace & Build (`npm`) | `npm` workspaces, `package-lock.json`, TypeScript `6.0.3` | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Avoids POSIX-only shell scripts in `package.json`. |
| Shared Contracts & Zod | `@relay/contracts`, 10 Draft-07 JSON Schemas, 9-tool registry | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Pure JS/TS, no OS-specific dependencies. |
| SQLite Persistence (`node:sqlite`) | Built-in `DatabaseSync` (`node:sqlite`), WAL mode, FKs, v2 migrations | VERIFIED (experimental warning) | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | No native compilation required; verify WAL locking and antivirus interaction on Windows. |
| DB File Permissions | `fs.chmodSync(dbPath, 0o600)` on non-Windows only | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Windows NTFS ACL hardening (user-only SID) is deferred to the Windows Desktop packaging phase. |
| Path Normalization & Containment | `path.resolve()`, `path.relative()`, case-insensitive comparison when `process.platform === "win32"` | VERIFIED (unit logic) | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Windows drive-letter casing, short 8.3 names, junctions, and NTFS ADS require native Windows testing. |
| UNC / Extended Device / Drive-Relative Paths | `isUncOrDevicePath()` (`\\`, `//`, `\\?\`, `\\.\`), `isDriveRelativeWindowsPath()` (`C:foo`) | VERIFIED (string pattern checks) | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Fail-closed by default (`allowUncPaths: false`). |
| Symlink / Reparse Point Checks | `fs.lstatSync` + `fs.realpathSync.native` + broken-symlink rejection | VERIFIED (POSIX symlinks) | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | NTFS junctions and directory symlinks require Windows testing. |
| Executable Identity & Allowlist | Canonical `realpath` exact match, optional `trustedDirs` & `expectedSha256`, shell wrapper blocklist (`cmd.exe`, `powershell.exe`, `pwsh.exe`, etc.) | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Pre-spawn SHA-256 re-check reduces TOCTOU window; does not eliminate OS-level TOCTOU. |
| Process Spawning | `shell: false`, `windowsHide: true`, allowlisted `env` | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | `windowsHide: true` prevents console flicker on Windows; `.cmd`/`.bat` shims are intentionally not invoked via shell. |
| Process-Tree Termination | `ProcessTreeTerminator` strategy interface | VERIFIED (`posix_process_group`, kills grandchild on timeout) | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` (`windows_direct_only` fallback) | **Limitation:** Full Windows process-tree killing requires native Windows Job Objects (not bundled in Phase 1.1). Current Windows fallback signals direct child only and never kills unrelated processes by executable name. |
| Crash / Restart Recovery | Automatic startup recovery, `isProcessAlive(pid)` signal-`0` probe, idempotent report | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | `process.kill(pid, 0)` behavior on Windows and PID reuse edge cases require Windows testing. |
| Secret Storage (DPAPI / Credential Manager) | Not implemented in Phase 1.1 (no raw secrets stored in DB) | DEFERRED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Planned for Desktop App / credential integration phase. |
| Dev Preview Server (`server.js`) | Loopback `127.0.0.1:3000` default (`RELAY_PREVIEW_HOST` override) | VERIFIED | `NOT RUN — WINDOWS ENVIRONMENT REQUIRED` | Development preview inspector only, not the production runtime. |
