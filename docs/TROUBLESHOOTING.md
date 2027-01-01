# Troubleshooting

- If the dashboard cannot open the database, verify `.relay` exists and `RELAY_DB_PATH` is writable.
- If routing is denied, verify project, connection, binding, agent availability and working directory.
- If MCP HTTP is inaccessible, verify loopback host/port and `RELAY_MCP_TOKEN`.
- If an external agent is unavailable, do not override availability with fallback; install/configure it first.
