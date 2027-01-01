# Master Test Evidence

The following commands were verified in the repository environment.

| Command | Result |
| --- | --- |
| `pnpm run typecheck` | PASS |
| `pnpm run build` | PASS |
| `pnpm run lint` | PASS |
| `pnpm run format:check` | PASS |
| `pnpm --filter @relay/contracts run test` | PASS: 20 |
| `pnpm --filter @relay/local-runtime run test` | PASS: 23, 2 skipped due Windows symlink privilege |
| `pnpm --filter @relay/agent-adapters run test` | PASS: 6 |
| `pnpm --filter @relay/autonomy run test` | PASS: 9 |
| `pnpm --filter @relay/mcp-server run test` | PASS: 4 |
| Dashboard live `/health` | PASS: HTTP 200, schema v4, RUNTIME_READY |
| Dashboard live `/dashboard` | PASS: HTTP 200 |
| Authenticated `/api/overview` | PASS: HTTP 200 |
| Live dashboard `/health` | PASS: HTTP 200, schema v4, RUNTIME_READY |
| Live dashboard `/dashboard` | PASS: HTTP 200 |
| Live MCP loopback HTTP listener | PASS: TCP connection to `127.0.0.1:3100`, `/mcp` listener logged |
| Node22 portable runtime | PASS: `v22.24.0`, ABI 127 |
| `better-sqlite3@11.10.0` binding | PASS: rebuilt from source under Node22 with allowlisted build |
| Final live backup integrity | PASS: `PRAGMA integrity_check` = `ok` |
| Isolated backup restore | PASS: 25 tables restored, integrity `ok` |
| Corrupted/missing/interrupted restore | PASS rejection behavior recorded |
