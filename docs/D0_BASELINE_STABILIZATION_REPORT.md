# D0 Baseline Stabilization Report

**Mission:** D0 — Baseline Stabilization & Engineering Quality Recovery
**Repository:** `D:\FTP\AUTONOMOUS-PROJECT-RELAY`
**Branch:** `main`
**HEAD:** `ee44279bf172d28ab628c8487fe92ea89a45fc60` (`Phase 1`)
**Host:** Windows (`win32`), Node `v26.13.0`, pnpm `12.31.0`, Git Bash
**Mode:** Task Completion Mode
**Final status:** **DONE_VERIFIED** (local acceptance verified; see §7 for unverified external items)

No commit, stage, reset, or push was performed. All changes remain in the working tree.

---

## 1. Change plan (before implementation)

| ID | Failing behavior | Root cause | Fix | Affected files | Regression test |
| --- | --- | --- | --- | --- | --- |
| A1 | 6 agent-adapter tests failed on Windows (`expected 'failed' to be 'blocked'` etc.) | POSIX shebang fixtures (`#!/usr/bin/env node`, no extension) cannot be started by `spawn(..., {shell:false})` on Windows | Shell-free launcher helper: native `.exe`/`.com` direct; Node-shebang scripts via `process.execPath`; `.cmd`/`.bat` fail closed | `apps/local-runtime/src/execution/direct-executable.ts` (new), `process-supervisor.ts`, `packages/agent-adapters/src/types.ts` | New D0-A tests in `local-runtime.test.ts`; existing adapter/MCP tests |
| A2 | 1 MCP lifecycle test failed on Windows | Same shebang + `shell:false` cause in supervisor and `probeVersionSafe` | Same helper used by supervisor and version probe | `packages/agent-adapters/src/types.ts`, `process-supervisor.ts` | Existing MCP lifecycle test |
| A3 | Windows PATH lookup did not find an extensionless shebang binary | `findExecutableOnPath` appended only `PATHEXT` extensions on Windows | Try `PATHEXT` candidates first, then the exact name | `packages/agent-adapters/src/types.ts` | Existing discovery test |
| A4 | Cancellation test raced on Windows | Fixed 120 ms sleep was shorter than Node startup + probe time for a shebang fixture | Poll `supervisor.isTaskRunning()` (bounded) before terminating; assertion strengthened | `packages/agent-adapters/tests/agent-adapters.test.ts` | Existing cancellation test |
| B1 | Root lint: 7,330 problems (7,327 errors, 3 warnings) | Vendored Zod tree (840 files) under `packages/contracts/zod` was linted; plus 9 first-party errors | Ignore vendored/generated trees with rationale; fix all 9 first-party errors | `eslint.config.mjs`, 3 source files | `pnpm run lint`, scoped eslint |
| B2 | Secret-store had weak XOR file fallback and 2 lint errors | Dead helper still contained insecure fallback and `any`/empty catch | Removed XOR fallback (fail honest if OS store unavailable); fixed types/empty blocks; corrected SQLite column mapping | `windows-sqlite-secret-store.ts` | lint + code inspection |
| C1 | Root format check: 920 files; scoped 43 files | Default `endOfLine: lf` conflicted with CRLF working tree; vendored files in scope | `endOfLine: "auto"`; ignore vendored/generated/markdown/lockfile; format first-party files | `.prettierrc.json`, `.prettierignore`, changed files | `pnpm run format:check` |
| D1 | Both workflow YAML files were not runnable GitHub Actions | They were documentation-style config, not Actions syntax (no `on:`/`jobs:`) | Converted both to valid least-privilege workflows with real jobs | `.github/workflows/codeql.yml`, `.github/workflows/dependency-graph.yml` | YAML parse + structural inspection (§ D0_CI_AND_QUALITY_REPORT) |
| E1 | README/docs had stale npm/Linux/toolchain claims | Docs not updated after pnpm migration and Windows work | Corrected README commands/links/status; added explicit status notes to design docs; kept parent plan/spec untouched | `README.md`, `ARCHITECTURE.md`, `docs/TECHNICAL_DECISIONS.md`, `docs/SECURITY_MODEL.md`, `docs/WINDOWS_COMPATIBILITY.md` | inspection |

---

## 2. Windows process compatibility (D0-A)

**Original problem:** the agent-adapters suite failed 6/6 and the MCP lifecycle test failed on Windows with POSIX shebang fixtures.

**Root cause:** fixture scripts are extensionless files whose first line is `#!/usr/bin/env node`. POSIX kernels interpret the shebang; Windows does not. `spawn(..., { shell: false })` therefore failed, while `shell: true` was (correctly) forbidden for security.

**Implementation:**
- New helper `apps/local-runtime/src/execution/direct-executable.ts`:
  - rejects empty, relative, or NUL-containing paths;
  - preserves the argv array exactly;
  - POSIX: launches the executable directly (kernel handles shebang);
  - Windows `.exe` / `.com`: launches directly;
  - Windows Node-shebang scripts: launches `process.execPath` with `[scriptPath, ...args]`, so no shell is involved;
  - Windows `.cmd` / `.bat` and non-Node scripts: throw `UnsupportedWindowsExecutableError` (fail closed).
- `ProcessSupervisor` calls the helper inside the existing spawn try/catch; session `executable` and SHA-256 still identify the allowlisted script. The audit detail now includes the launch mode.
- `probeVersionSafe` uses the same helper, so `--version` probing works on Windows with `shell:false`.
- `findExecutableOnPath` now also tries the exact (extensionless) name on Windows after `PATHEXT` candidates.

**Security implications:**
- `shell: true` is never used; argv boundaries are never re-parsed.
- `.cmd`/`.bat` shims are refused instead of invoking `cmd.exe` with untrusted prompt text.
- Executable allowlist, realpath match, SHA-256 identity and pre-spawn hash re-check are unchanged.
- Limitation: real vendor CLIs on Windows are often `.cmd` shims. They are not installed or verified on this host; a `.exe` or Node-script target is required by the current direct launcher.

Full evidence: `docs/D0_WINDOWS_COMPATIBILITY_REPORT.md`.

---

## 3. Test results (actual, after implementation)

| Command | Exit code | Result |
| --- | --- | --- |
| `pnpm run typecheck` | 0 | PASS |
| `pnpm run build` | 0 | PASS |
| `pnpm run test` | 0 | PASS |
| `pnpm --filter @relay/contracts run test` | 0 | 20 passed (20) |
| `pnpm --filter @relay/local-runtime run test` | 0 | 22 passed, 2 skipped (24) |
| `pnpm --filter @relay/agent-adapters run test` | 0 | 6 passed (6) |
| `pnpm --filter @relay/autonomy run test` | 0 | 9 passed (9) |
| `pnpm --filter @relay/mcp-server run test` | 0 | 4 passed (4) |
| `pnpm run lint` | 0 | PASS |
| `pnpm run format:check` | 0 | PASS |

`@relay/dashboard` has no test script. No tests were skipped or deleted; the root command covers all 5 test suites.

### Skipped tests (exact reason)
Two tests in `apps/local-runtime/tests/local-runtime.test.ts` are skipped by `it.skipIf(!canCreateSymlinks())`:
- line 212: `rejects symlink escape outside authorized directory`
- line 795: `SEC-003: rejects UNC, device, drive-relative paths, and broken symlinks`

Reason: `canCreateSymlinks()` probes symlink creation once and returned false on this Windows account (no `SeCreateSymbolicLinkPrivilege`). Earlier Linux runs executed them; they remain guarded, not removed.

### Before/after comparison

| Check | Before (audit) | After (D0) |
| --- | --- | --- |
| `pnpm run test` | exit 1 (stopped at agent-adapters, 6 failed) | exit 0 (all suites) |
| `@relay/agent-adapters` tests | 6 failed (6) | 6 passed (6) |
| `@relay/mcp-server` tests | 1 failed, 3 passed (4) | 4 passed (4) |
| `@relay/local-runtime` tests | 17 passed, 2 skipped | 22 passed, 2 skipped (5 new D0-A tests) |
| `pnpm run lint` | exit 1: 7,330 problems (7,327 errors, 3 warnings) | exit 0: 0 problems |
| Scoped ESLint (first-party) | exit 1: 9 errors | exit 0: 0 problems |
| `pnpm run format:check` | exit 1: 920 files | exit 0: all matched files pass |
| Scoped Prettier | exit 1: 43 files | exit 0 |

---

## 4. Lint and format recovery (D0-B, D0-C)

- `eslint.config.mjs` ignores `packages/contracts/zod/**` (vendored third-party Zod sources, 840 tracked files) and `packages/contracts/src/*.d.ts` (generated declaration artifacts). Rationale comments are in the config. No first-party source directory is excluded.
- Fixed 9 first-party lint errors:
  - `windows-filesystem-security.ts`: unused imports (`join`, `basename`, `dirname`), unused `name`, useless initial assignment, unused `config` parameter renamed `_config`.
  - `windows-sqlite-secret-store.ts`: `any` replaced with a typed metadata entry; empty catch blocks documented.
  - `process-supervisor.ts`: removed unused type import.
- `.prettierrc.json`: added `"endOfLine": "auto"` so each file keeps its existing CRLF/LF style. Existing first-party code already matched Prettier rules once line endings are preserved.
- `.prettierignore`: added `*.md` (preserve Markdown content), `packages/contracts/zod`, `packages/contracts/src/*.d.ts`, `packages/contracts/src/*.js` (generated JS artifacts), and `pnpm-lock.yaml`.
- Formatted changed first-party files with Prettier (`direct-executable.ts`, `windows-sqlite-secret-store.ts`, `windows-filesystem-security.ts`, `local-runtime.test.ts`, `agent-adapters.test.ts`, `types.ts`, `apps/mcp-server/tsconfig.json`).

**Not claimed:** excluded vendored/generated/Markdown files were not linted or reformatted.

---

## 5. Security review

- No hardcoded credentials introduced.
- Removed insecure XOR + base64 file fallback from the unwired secret-store helper. If keytar is unavailable or fails, the secret is not persisted and retrieval returns `null`; metadata records `windowsDpapiProtected: false`. Also fixed SQLite snake_case row mapping that previously read wrong fields.
- No shell execution added; `shell: false` preserved in supervisor, probes, diff collector, and notifications.
- Authorization, approval, executable allowlist, SHA-256 checks, audit writes and fail-closed behavior were not weakened.
- Constant-time token auth, Origin checks, loopback-only binding, body caps unchanged.
- `DPAPI` / Credential Manager remains unverified. No production secret storage is wired.
- `.github` files are preserved (converted to valid workflows); license and existing assets untouched.

**Vulnerability note outside D0 scope:** the unwired `windows-sqlite-secret-store.ts` still opens a metadata database under `%APPDATA%` and relies on keytar; its `getSqliteConnection` creates its own table rather than using the runtime schema. Treat it as unreviewed until a dedicated credential mission wires and verifies it.

---

## 6. Files changed or created

**New:**
- `apps/local-runtime/src/execution/direct-executable.ts`
- `docs/D0_BASELINE_STABILIZATION_REPORT.md` (this file)
- `docs/D0_WINDOWS_COMPATIBILITY_REPORT.md`
- `docs/D0_CI_AND_QUALITY_REPORT.md`

**Modified:**
- `.github/workflows/codeql.yml`
- `.github/workflows/dependency-graph.yml`
- `.prettierignore`
- `.prettierrc.json`
- `ARCHITECTURE.md`
- `README.md`
- `apps/local-runtime/src/index.ts`
- `apps/local-runtime/src/security/windows-filesystem-security.ts`
- `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts`
- `apps/local-runtime/src/supervisor/process-supervisor.ts`
- `apps/local-runtime/tests/local-runtime.test.ts`
- `apps/mcp-server/tsconfig.json` (trailing newline only)
- `docs/SECURITY_MODEL.md`
- `docs/TECHNICAL_DECISIONS.md`
- `docs/WINDOWS_COMPATIBILITY.md`
- `eslint.config.mjs`
- `package.json` (added `packageManager: pnpm@12.31.0`, `engines.node >=22`)
- `packages/agent-adapters/src/types.ts`
- `packages/agent-adapters/tests/agent-adapters.test.ts`

**Preserved untracked user files (untouched):**
- `Plan/Dashboard & Agent Routing Specification.md`
- `docs/DASHBOARD_ARCHITECTURE_AUDIT.md`
- `docs/DASHBOARD_IMPLEMENTATION_ROADMAP.md`
- `docs/DASHBOARD_REQUIREMENT_TRACEABILITY.md`

`Plan/Project Plan.md` was not modified. No dependency versions were upgraded. No package manager change.

---

## 7. Remaining limitations / not verified

1. **Linux/macOS live execution:** not available in this environment. The POSIX path is simple (`command = executablePath`, args unchanged) and is covered by platform-simulated unit tests, and the CI workflow targets `ubuntu-latest`, but no Linux test run was executed in D0.
2. **Remote GitHub Actions run:** workflows parse as valid YAML with `on:`, `permissions:`, `concurrency:` and jobs; no remote run was executed or claimed. `actionlint` was not available; YAML parsing by PyYAML is the local validation performed.
3. **Windows `.cmd`/`.bat` agent shims:** intentionally refused by the direct launcher; real vendor CLIs were not installed/tested.
4. **Real external services:** Claude/Codex/Gemini real CLIs, live ChatGPT/MCP session, Telegram delivery, Windows toast/sound, desktop PowerShell launcher and DPAPI/Credential Manager were not executed.
5. **Symlink tests:** the two symlink-dependent tests are skipped on this host due to missing symlink privilege.
6. **Tooling:** `pnpm` version in CI is read from `packageManager` (`pnpm@12.31.0`); compatibility of the GitHub-hosted runner with that exact pnpm version was not verified remotely.

---

## 8. Definition-of-Done checklist

- [x] Windows agent-adapter fixture failures fixed (6/6 pass).
- [x] MCP lifecycle Windows failure fixed (4/4 pass).
- [x] Regression tests cover the original problems (5 new D0-A tests + existing suites passing).
- [x] First-party ESLint errors resolved (root and scoped lint exit 0).
- [x] Vendored/generated lint exclusions justified in config and report.
- [x] First-party formatting checks pass (root exit 0).
- [x] Typecheck passes (exit 0).
- [x] Build passes (exit 0).
- [x] Root test command passes on Windows; skipped symlink tests and platform limits documented.
- [x] CI workflow files are valid YAML with real triggers, permissions, jobs and steps.
- [x] Documentation corrected for D0 baseline; unresolved architectural conflicts recorded, not silently resolved.
- [x] No existing security control weakened; insecure XOR fallback removed.
- [x] No unrelated features implemented (no D1/D2/Dashboard/ChatGPT connector work).
- [x] All three D0 reports complete.
- [x] Final Git diff inspected (`git diff --check` exit 0; `git status` reviewed).
- Limitation: Linux/macOS and remote Actions runs not executed (documented above).

**Recommended next mission:** D1 — contracts and schema migration v4 (connection profiles, bindings, prompt envelopes/deliveries, routing tuple), after a short decision pass on the open D0 documentation conflicts.
