# D0 CI and Quality Report

**Scope:** D0-B (lint), D0-C (format), D0-D (CI), D0-E (toolchain/documentation accuracy).
**Host:** Windows (`win32`), Node `v26.13.0`, pnpm `12.31.0`.
**Status:** **DONE_VERIFIED** locally; remote GitHub Actions run was not executed.

---

## 1. Lint recovery (D0-B)

### Original problem
- Root `pnpm run lint`: exit 1, **7,330 problems (7,327 errors, 3 warnings)**.
- Scoped ESLint on first-party source/tests: exit 1, **9 errors**.

### Root cause
1. `eslint.config.mjs` ignored `node_modules`, `dist`, `.github`, `docs`, `public`, lockfiles — but not vendored third-party sources at `packages/contracts/zod/**` (840 tracked files). These generated 7,321 problems.
2. `packages/contracts/src/*.d.ts` are committed generated declaration artifacts.
3. Nine real first-party errors:
   - `apps/local-runtime/src/security/windows-filesystem-security.ts`: unused imports `join`, `basename`, `dirname`; unused variable `name`; useless initial assignment to `type`; unused parameter `config`.
   - `apps/local-runtime/src/storage/windows-sqlite-secret-store.ts`: `@typescript-eslint/no-explicit-any`; empty catch block.
   - `apps/local-runtime/src/supervisor/process-supervisor.ts`: unused type import `WindowsProcessTreeTerminator`.

### Implementation
- Added ignored paths with rationale comments in `eslint.config.mjs`:
  - `packages/contracts/zod/**` — vendored third-party Zod sources.
  - `packages/contracts/src/*.d.ts` — generated declaration artifacts.
- Fixed all 9 first-party errors. No first-party source directory was excluded and no rule was disabled.
- Secret-store cleanup also removed the insecure XOR file fallback (see D0_BASELINE_STABILIZATION_REPORT §5).

### Actual results (after)

| Command | Exit code | Result |
| --- | --- | --- |
| `pnpm run lint` (`eslint .`) | 0 | 0 problems |
| Scoped ESLint (contracts/local-runtime/agent-adapters/mcp-server/autonomy/dashboard src+tests, `server.js`, `eslint.config.mjs`) | 0 | 0 problems |

### Scope statement
- **First-party lint:** clean (0 problems), verified by root and scoped runs.
- **Excluded third-party/generated:** `packages/contracts/zod/**` (840 files), `packages/contracts/src/*.d.ts` (generated). These were not linted in D0 and are not claimed clean.
- **Remaining warnings:** none in linted scope. (The 3 warnings in the original 7,330 count came from vendored/generated files.)

---

## 2. Formatting recovery (D0-C)

### Original problem
- Root `pnpm run format:check`: exit 1, **920 files**.
- Scoped Prettier on first-party source/tests: exit 1, **43 files**.

### Root cause
- `.prettierrc.json` used the default `endOfLine: "lf"`, while the working tree files are CRLF. Prettier therefore reported nearly every file as different even when tokens were already formatted.
- The root check also scanned vendored Zod sources, the pnpm lockfile, generated `.js`/`.d.ts` artifacts next to contracts sources, and Markdown (`Plan/`, `memory/`, root docs) that must be preserved as written.

### Implementation
- `.prettierrc.json`: added `"endOfLine": "auto"` (keeps each file's existing line-ending style).
- `.prettierignore`: added:
  - `*.md` — Markdown content is preserved as written (docs were already ignored; this also covers root docs, `Plan/`, `memory/`).
  - `packages/contracts/zod` — vendored third-party sources.
  - `packages/contracts/src/*.d.ts` and `packages/contracts/src/*.js` — generated artifacts.
  - `pnpm-lock.yaml` — lockfile, owned by pnpm.
- Ran Prettier on changed first-party files: `direct-executable.ts`, `windows-sqlite-secret-store.ts`, `windows-filesystem-security.ts`, `local-runtime.test.ts`, `agent-adapters.test.ts`, `types.ts`, `apps/mcp-server/tsconfig.json`.
- No unrelated mass reformatting was done. `Plan/` files and existing documentation content were not reformatted.

### Actual results (after)

| Command | Exit code | Result |
| --- | --- | --- |
| `pnpm run format:check` | 0 | `All matched files use Prettier code style!` |
| Scoped Prettier on first-party source/tests | 0 | PASS |

Before/after: 920 files → 0 failures in checked scope; scoped 43 → 0. Excluded files (vendored/generated/Markdown/lockfile) were not checked and are not claimed formatted.

---

## 3. CI recovery (D0-D)

### Original problem
Both existing workflow files were not valid GitHub Actions workflows:
- `.github/workflows/codeql.yml` was a configuration-style document (`language:`, `build:`, `exclude:`) with no `on:` triggers, `jobs:` or steps.
- `.github/workflows/dependency-graph.yml` was a custom YAML description of package-manager/internal packages with no `on:`/`jobs:`.

### Implementation

#### `.github/workflows/codeql.yml`
Converted to a real GitHub Actions workflow:
- Triggers: `push` to `main`, `pull_request` to `main`, weekly schedule (`30 4 * * 1`), `workflow_dispatch`.
- Permissions (least privilege): `contents: read`, `actions: read`, `security-events: write`.
- Concurrency: `codeql-${{ github.workflow }}-${{ github.ref }}`, cancel in progress.
- Job `analyze` on `ubuntu-latest`, timeout 30 min, matrix `language: [javascript-typescript]`.
- Steps: `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4` (Node `22.x`, cache `pnpm`), `pnpm install --frozen-lockfile`, `github/codeql-action/init@v3` (`queries: security-extended`), `pnpm run typecheck`, `pnpm run build`, `github/codeql-action/analyze@v3`.

#### `.github/workflows/dependency-graph.yml`
Replaced the custom YAML with a real baseline CI workflow (kept the filename for history; header explains that GitHub builds the dependency graph automatically from manifests + `pnpm-lock.yaml`):
- Triggers: `push` to `main`, `pull_request` to `main`, `workflow_dispatch`.
- Permissions: `contents: read` only.
- Concurrency: `ci-${{ github.workflow }}-${{ github.ref }}`, cancel in progress.
- Job `verify`: matrix `os: [windows-latest, ubuntu-latest]`, `node: ["22.x"]`, timeout 25 min.
- Steps: checkout, pnpm setup, Node setup with pnpm cache, `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run build`, `pnpm run test`, `pnpm run lint`, `pnpm run format:check`.
- No secrets are referenced. Failing typecheck/build/tests/lint/format fails the job (no `continue-on-error`).

### Local validation performed
- YAML parse with Python `yaml.safe_load`:
  - `.github/workflows/codeql.yml` → `YAML_OK dict`, exit 0.
  - `.github/workflows/dependency-graph.yml` → `YAML_OK dict`, exit 0.
- Structural inspection confirmed `on:`, `permissions:`, `concurrency:`, `jobs:` and `runs-on:` in both files.

### Not verified
- **No remote GitHub Actions run was executed.** The workflows are valid YAML with real jobs/steps, but no run was observed on GitHub.
- `actionlint` was not available locally, so schema-level validation of GitHub Actions keys beyond YAML parsing was not run.
- `pnpm/action-setup@v4` reads the exact version from root `package.json` `packageManager` (`pnpm@12.31.0`). Compatibility of the GitHub-hosted runner with that version was not verified remotely.
- The CI job runs on Node `22.x`; local verification used Node `v26.13.0`.

---

## 4. Toolchain and documentation accuracy (D0-E)

### Corrections made (factual baseline only)

| Document | Before | After |
| --- | --- | --- |
| `README.md` | npm + `package-lock.json` authoritative; `npm install/run` commands; local runtime "hardened on Linux; Windows NOT RUN"; broken links `docs/ARCHITECTURE.md`, `docs/MCP_SERVER.md`; old Windows test claim | pnpm + `pnpm-lock.yaml` authoritative; `pnpm` commands; `packageManager: pnpm@12.31.0`, `engines.node >=22`; Windows D0 test status; fixed links to `ARCHITECTURE.md` / `MCP_SERVER.md`; added D0 report links; not-verified list updated |
| `ARCHITECTURE.md` | Design presented without baseline caveat | Added D0 note: Electron/React/Vite/`packages/desktop` not implemented; actual dashboard/launcher/runtime stack |
| `docs/TECHNICAL_DECISIONS.md` | Decisions 1, 5, 6, 11, 12 read as current choices | Added D0 note recording design-only decisions, npm→pnpm supersession, actual `node:sqlite` runtime use, and open conflicts |
| `docs/SECURITY_MODEL.md` | Electron dialog, keytar storage, `DASHBOARD_BIND` remote mode described as current | Added D0 status note; §6 corrected: secret storage unwired, env-only Telegram token, XOR fallback removed, DPAPI unverified, non-loopback always refused |
| `docs/WINDOWS_COMPATIBILITY.md` | Stale Linux host (Node 22.24.0, npm 10.9.9), "Windows NOT RUN" matrix | Rewritten with D0 Windows verification summary and honest per-capability status (symlink skips, `.cmd` refusal, DPAPI/Toast/launcher not verified) |
| `apps/mcp-server/tsconfig.json` | Missing trailing newline (Prettier failure) | Added trailing newline only |
| `package.json` | No package manager pin or engine | Added `"packageManager": "pnpm@12.31.0"` and `"engines": { "node": ">=22" }` |

### Preserved, not silently resolved
- `Plan/Project Plan.md` — untouched.
- `Plan/Dashboard & Agent Routing Specification.md` — untouched (untracked user file).
- Existing audit deliverables in `docs/DASHBOARD_*.md` — untouched.
- Open architectural conflicts (Electron vs PowerShell launcher, React/Vite vs vanilla dashboard, 9 MCP tools vs 15 parent-plan capabilities, remote access refusal, DPAPI status) are recorded in the D0 note and baseline report for a later decision mission. They were not silently resolved or implemented.

### Not claimed
- Electron exists — no; docs say it does not.
- Production-grade DPAPI — no; docs say it is unverified and the helper is unwired.
- Real ChatGPT connectivity — no; not tested, not claimed.
- Real vendor CLIs, live Telegram/toast/sound — not tested, marked unverified.

---

## 5. Final quality command results

| Command | Exit code | Result |
| --- | --- | --- |
| `pnpm run typecheck` | 0 | PASS |
| `pnpm run build` | 0 | PASS |
| `pnpm run test` | 0 | 20 + 22 (2 skipped) + 6 + 9 + 4 tests pass |
| `pnpm run lint` | 0 | 0 problems |
| `pnpm run format:check` | 0 | PASS |

No test was weakened, skipped, or deleted. The only test-harness change is the bounded poll for process start in the cancellation test, which adds an assertion that the process is running before termination.
