# MCP Connection Guide

This guide explains how to run and connect the local `AUTONOMOUS-PROJECT-RELAY` MCP server (`@relay/mcp-server`).

> **Important Cloud Connectivity Constraint:** Cloud-hosted ChatGPT **cannot** connect directly to a `localhost` / `127.0.0.1` server or a local `stdio` process on your PC. Connecting a cloud AI client to a local MCP server requires a supported MCP client bridge, desktop connector, or authenticated TLS tunnel configured separately. Phase 2 intentionally does **not** deploy any public cloud endpoint or tunnel.

## 1. Build the Workspace

```bash
npm install --no-audit --no-fund
npm run build
```

## 2. Configure Environment (No Secrets in Source Control)

Copy `.env.example` or export variables in your shell:

```bash
export RELAY_DB_PATH="$HOME/.relay/relay.db"
export RELAY_AUTHORIZED_PROJECTS="/absolute/path/to/your/project"
# Optional binary overrides if agent CLIs are not on PATH:
# export RELAY_CLAUDE_BIN="/absolute/path/to/claude"
# export RELAY_CODEX_BIN="/absolute/path/to/codex"
# export RELAY_GEMINI_BIN="/absolute/path/to/gemini"
```

Only explicitly listed absolute paths in `RELAY_AUTHORIZED_PROJECTS` are registered as authorized projects.

## 3. Connect via Local `stdio` (Default)

Local MCP clients that support stdio servers (e.g., MCP Inspector, local CLI/desktop MCP hosts) can launch:

```json
{
  "mcpServers": {
    "autonomous-project-relay": {
      "command": "node",
      "args": ["/absolute/path/to/AUTONOMOUS-PROJECT-RELAY/apps/mcp-server/dist/cli.js"],
      "env": {
        "RELAY_DB_PATH": "/absolute/path/to/relay.db",
        "RELAY_AUTHORIZED_PROJECTS": "/absolute/path/to/your/project"
      }
    }
  }
}
```

Diagnostics are emitted strictly to `stderr`. `stdout` carries only MCP JSON-RPC frames.

## 4. Connect via Optional Loopback HTTP

For local tooling requiring Streamable HTTP:

```bash
export RELAY_MCP_TRANSPORT=http
export RELAY_MCP_HOST=127.0.0.1
export RELAY_MCP_PORT=3100
export RELAY_MCP_TOKEN="replace-with-strong-local-random-token"
node apps/mcp-server/dist/cli.js
```

- Endpoint: `http://127.0.0.1:3100/mcp`
- Pass header: `Authorization: Bearer <RELAY_MCP_TOKEN>`
- Non-loopback bind addresses (`0.0.0.0`, external IPs) are rejected by default in Phase 2.

## 5. Available Tools

After connecting, `tools/list` exposes the 9 canonical tools:
`submit_task`, `get_task_status`, `get_agent_report`, `get_code_diff`, `get_test_results`, `request_correction`, `get_task_history`, `list_authorized_projects`, and `list_available_agents`.

## 6. Windows Notes

Path configuration on Windows uses standard Windows absolute paths (e.g., `C:\\Projects\\MyApp`). Execution on Windows has **not** been tested yet (`NOT RUN — WINDOWS ENVIRONMENT REQUIRED`).
