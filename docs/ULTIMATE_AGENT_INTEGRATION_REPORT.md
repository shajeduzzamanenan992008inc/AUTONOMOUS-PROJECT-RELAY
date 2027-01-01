# Ultimate Agent Integration Report

## Claude Code

- Discovered version: 2.1.322
- Authentication probe: implemented and live verified
- Probe result: `cli_login_verified`
- Live execution: attempted with explicit gateway model
- Result: bounded timeout/hang; no live output or file evidence
- Root cause: local `ANTHROPIC_MODEL=auto` gateway setup reported `unrecognized_model`;
  explicit gateway model still did not return within 180 seconds

## Codex

- Discovered version: codex-cli 0.167.2
- Authentication probe: implemented and live verified
- Probe result: `cli_login_verified`
- Live read-only test: started
- Result: blocked by account usage limit

## Gemini

- Executable absent
- Not globally installed
- Status: BLOCKED

## Custom adapter

- Adapter contract and process supervisor tested through fixture adapters

## Routing

Server-side binding and process launch revalidation remain in place. OAuth login availability
does not bypass project authorization or exclusive routing.
