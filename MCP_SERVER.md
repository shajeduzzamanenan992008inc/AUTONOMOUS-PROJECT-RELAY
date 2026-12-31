# Operational MCP Server (`@relay/mcp-server`)

Phase 2 implements the real operational Model Context Protocol server in `apps/mcp-server` (`@relay/mcp-server`) using the official `@modelcontextprotocol/sdk` (`^1.32.3`).

## Canonical Tool Surface (All 9 Tools)

Registered directly against `@relay/contracts` `MCP_TOOL_REGISTRY` and Zod schemas:

| Tool | Scope | Purpose |
| --- | --- | --- |
| `submit_task` | write | Submit a task targeting an explicitly authorized project. High-risk tasks (`destructive`, `push`) pause in `awaiting_approval`. |
| `get_task_status` | read | Return current lifecycle status, attempt count, risk level, and update timestamp. |
| `get_agent_report` | read | Return sanitized, bounded stdout/stderr evidence, SHA-256 content hash, and changed file list. |
| `get_code_diff` | read | Return the real unified git diff captured as evidence (`hasDiff: false` when absent — never fabricated). |
| `get_test_results` | read | Return structured test results collected as evidence (`hasTestResults: false` when absent). |
| `request_correction` | write | Create a follow-up correction task referencing a prior task while preserving original history. |
| `get_task_history` | read | List historical tasks for an authorized project with `limit` (1–200) and `cursor` pagination. |
| `list_authorized_projects` | read | List explicitly authorized project directories (excludes revoked unless `includeRevoked: true`). |
| `list_available_agents` | read | List probed local coding agents and their honest availability/capability status. |

## Transports

1. **Local `stdio` (default)** — `StdioServerTransport`. Used by local MCP clients launching `node apps/mcp-server/dist/cli.js` (or `relay-mcp-server`). `stdout` is strictly reserved for JSON-RPC frames; all diagnostic messages are written to `stderr`.
2. **Optional loopback-only Streamable HTTP** — `StreamableHTTPServerTransport` in stateless mode (`RELAY_MCP_TRANSPORT=http`).
   - Enforces loopback-only binding (`127.0.0.1`, `localhost`, or `::1`); refuses `0.0.0.0` or external interfaces.
   - Supports Bearer token authentication (`RELAY_MCP_TOKEN`) verified via `crypto.timingSafeEqual`.
   - Rejects cross-origin browser requests (`Origin` must be absent or loopback).
   - Caps request bodies at 1 MiB.
   - Exposes `/mcp` only; all other paths return `404`.

## Security & Error Handling Guarantees

- Every tool validates input strictly against the `@relay/contracts` Zod schema (`.strict()`).
- Project-scoped and task-scoped tools verify that the referenced project exists, is `active`, and has an active authorization record.
- Output strings (`stdoutSanitized`, `stderrSanitized`, `diff.unified`, `testResults.raw`) pass through `sanitizeUntrustedOutput()` and are capped by `maxOutputBytes`.
- All tool calls record an entry in `audit_log` with `actor: "mcp_client"`.
- Errors return structured JSON with `isError: true` and canonical error codes (`invalid_input`, `unauthorized_project`, `not_found`, `approval_required`, `policy_denied`, `runtime_not_ready`, `internal_error`). Raw stack traces, API keys, and environment variables are never returned.

## Configuration Variables

See `.env.example`:

- `RELAY_DB_PATH` — SQLite runtime database path (default `.relay/relay.db`).
- `RELAY_AUTHORIZED_PROJECTS` — Comma-separated absolute paths explicitly opted in by the user.
- `RELAY_CLAUDE_BIN`, `RELAY_CODEX_BIN`, `RELAY_GEMINI_BIN` — Optional absolute executable overrides.
- `RELAY_MCP_TRANSPORT` — `stdio` (default) or `http`.
- `RELAY_MCP_HOST` — Loopback host for HTTP mode (default `127.0.0.1`).
- `RELAY_MCP_PORT` — Port for HTTP mode (default `3100`).
- `RELAY_MCP_TOKEN` — Optional Bearer token for loopback HTTP mode.
