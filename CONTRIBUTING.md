# Contributing Guide

## Development Workflow

### 1. Setup

```bash
# Install dependencies (workspace resolution via pnpm)
pnpm install --frozen-lockfile

# Verify TypeScript compiles
npm run typecheck

# Verify build succeeds
npm run build

# Run tests
npm run test

# Check formatting
npm run format:check
```

### 2. Branch Conventions

- All work happens on feature branches off `main`
- Branch names: `feature/short-description`, `fix/short-description`
- Never commit directly to `main`

### 3. Code Standards

- TypeScript must compile with 0 errors
- All new code must have tests
- Run `npm run lint` before committing
- Run `npm run format:check` before committing
- Follow existing code style in the repository

### 4. Adding New Packages

- Add package to `packages/` or `apps/`
- Update `pnpm-workspace.yaml` if needed
- Add `workspace:*` for internal dependencies (never bare version strings)
- Create `tsconfig.json` extending root config
- Add typecheck, build, and test scripts to `package.json`

### 5. Internal Dependencies

- **NEVER** use bare version strings like `"0.1.0"` or `"*"` for `@relay/*` packages
- Always use `workspace:*` for internal package dependencies
- This ensures pnpm resolves through the workspace graph, not the npm registry

### 6. Git Guidelines

- Commit messages follow conventional format
- Small, focused PRs preferred
- Squash merge recommended for feature branches
- Never force-push to shared branches

### 7. Quality Gates (must pass before PR)

| Check | Command | Exit Code |
|-------|---------|-----------|
| Install | `pnpm install --frozen-lockfile` | `0` |
| Typecheck | `npm run typecheck` | `0` |
| Build | `npm run build` | `0` |
| Lint | `npm run lint` | `0` |
| Tests | `npm run test` | `0` |
| Format check | `npm run format:check` | `0` |

### 8. Report Structure

All phase reports follow this format in `docs/`:
- `PHASE0_REPORT.md`
- `PHASE1_REPORT.md`
- `PHASE2_REPORT.md`
- etc.

New reports go in `docs/` directory, never at root.

### 9. Windows Development

- Paths use backslashes on Windows but forward slashes in git
- Node.js 22 with experimental `node:sqlite`
- Watch for NTFS junction behavior
- Test on Linux for full compatibility

### 10. Security

- Report vulnerabilities via GitHub Security Advisories
- Keep dependencies updated
- Run `pnpm audit` regularly
- All new dependencies require security review