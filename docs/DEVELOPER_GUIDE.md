# Developer Guide

Run workspace commands from the repository root:

```powershell
pnpm run typecheck
pnpm run build
pnpm run test
pnpm run lint
pnpm run format:check
```

The contracts package is authoritative for shared types and MCP schemas. Database changes
must use the migration sequence in `apps/local-runtime/src/database/migrations.ts`.
