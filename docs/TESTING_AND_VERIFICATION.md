# Testing and Verification

Run the complete quality suite:

```powershell
pnpm run typecheck
pnpm run build
pnpm run test
pnpm run lint
pnpm run format:check
```

Real external integrations must be separately observed and documented. Skips and unavailable
host capabilities are reported explicitly.
