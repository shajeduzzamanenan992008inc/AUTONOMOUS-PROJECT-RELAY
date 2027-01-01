# Agent and MCP Verification Report

## MCP

- Local initialize: PASS
- tools/list: PASS
- Nine tools discovered
- Missing bearer token: 401
- Cloud ChatGPT: BLOCKED

## Agents

- Claude executable/auth probe: available
- Claude live execution: hang/block
- Codex executable/auth probe: available
- Codex live execution: usage limit
- Gemini: absent
- Custom adapter: fixture-tested

CLI authentication is not reported as live coding execution.
