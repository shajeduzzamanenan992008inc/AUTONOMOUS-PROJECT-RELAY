# Master Architecture and Requirements

## Governing Identity

AUTONOMOUS-PROJECT-RELAY is a Windows-first local execution bridge. ChatGPT remains the
planning and review intelligence; Relay transports validated prompts, enforces project
authorization and routing, supervises agents, persists evidence, and exposes control surfaces.
Claude Code, Codex, and Gemini are external workers, not planning brains inside Relay.

## Final Architecture

- `@relay/contracts`: shared contracts, MCP registry, strict Zod validation.
- `@relay/local-runtime`: SQLite persistence, project authorization, command policy,
  process supervision, task lifecycle, recovery, audit and routing services.
- `@relay/agent-adapters`: Claude, Codex, Gemini and custom-compatible adapter interface.
- `@relay/autonomy`: orchestration infrastructure, evidence review, notification and loopback API.
- `@relay/mcp-server`: canonical nine-tool MCP stdio/loopback server.
- `@relay/dashboard`: Windows launcher composition and loopback web dashboard.
- Desktop surface: loopback dashboard launcher; Electron remains optional and is not required
  for the bridge-only architecture.

## Security and Routing Invariants

1. Project authorization is realpath-based and fail closed.
2. Dispatch requires an active project, connection, binding and agent tuple.
3. Process launch re-verifies routing and project working-directory ownership.
4. Binding changes do not alter an existing execution routing tuple.
5. No automatic fallback is permitted unless an explicitly approved route exists.
6. Browser API access remains loopback-only with Bearer and Origin enforcement.
7. Secrets are never stored in dashboard tables or application logs.
8. Evidence is content-hashed and cross-project ownership is enforced.

## External Integration Boundary

Live external ChatGPT, Telegram, Claude, Codex and Gemini behavior requires third-party
credentials/accounts or installed CLIs. Controlled test doubles and adapter fixtures are
verified locally; live delivery is only claimed after an observed real integration result.
