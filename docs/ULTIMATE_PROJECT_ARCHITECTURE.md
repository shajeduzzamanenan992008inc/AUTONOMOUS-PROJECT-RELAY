# Ultimate Project Architecture

## Responsibilities

- ChatGPT: planning, prompt authoring, review and next-step decisions.
- Relay: MCP transport, routing, execution, state, evidence and dashboard.
- Coding agents: authorized workers.
- Developer: authorization and sensitive approval authority.

## Components

- `packages/contracts`: shared schemas and MCP metadata.
- `apps/local-runtime`: SQLite, authorization, routing, task state, supervision and recovery.
- `packages/agent-adapters`: Claude, Codex, Gemini and custom adapter implementations.
- `apps/mcp-server`: stdio and loopback HTTP MCP transport.
- `packages/autonomy`: dashboard API, notifications, requirements and orchestration.
- `apps/dashboard`: Node dashboard launcher.
- `apps/desktop`: Windows PowerShell launcher.
- `packages/contracts/zod`: bundled Zod implementation.

Relay must not independently become a planning or review intelligence.
