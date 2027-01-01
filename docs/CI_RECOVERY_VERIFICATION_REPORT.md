# CI Recovery Verification Report

## Local verification

- `pnpm install --frozen-lockfile`: PASS
- Typecheck with all known dist directories removed: PASS
- `pnpm run build`: PASS
- `pnpm run test`: 63 PASS, 2 SKIPPED
- `pnpm run lint`: PASS
- `pnpm run format:check`: PASS

## Cross-platform status

- Windows remote CI: PASS in Baseline CI run `53121796075`
- Ubuntu remote CI: PASS in Baseline CI run `53121796075`
- CodeQL: PASS for commit `68fe874`
- Windows local environment: PASS
- Ubuntu local/container environment: pass verified by the GitHub Ubuntu runner

The local clean typecheck test removes build artifacts and proves source package resolution.
The post-push run proved both matrix OS jobs passed typecheck, build, test, lint and format.
