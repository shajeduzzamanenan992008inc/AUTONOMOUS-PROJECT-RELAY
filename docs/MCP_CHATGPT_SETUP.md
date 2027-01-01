# MCP and ChatGPT Setup

The canonical MCP server supports stdio and loopback HTTP transports.

For the local HTTP transport:

```powershell
$env:RELAY_MCP_TRANSPORT="http"
$env:RELAY_MCP_HOST="127.0.0.1"
$env:RELAY_MCP_PORT="3100"
$env:RELAY_MCP_TOKEN="<secret>"
$env:RELAY_DB_PATH="D:\Relay\.relay\relay.db"
pnpm --filter @relay/mcp-server run start
```

A localhost/stdio endpoint alone does not connect ChatGPT. A supported remote connector or
secure HTTPS bridge must be configured separately. No ChatGPT access or message injection
is claimed without an observed external session.
