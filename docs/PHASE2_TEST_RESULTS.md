# Phase 2 Test & Verification Results

Recorded on Linux (`4.19.0-gvisor x86_64`), Node.js `v22.24.0`, npm `10.9.9`.

## Automated Unit & Integration Tests (Vitest)

| Workspace | Test File | Tests | Status |
| --- | --- | --- | --- |
| `@relay/contracts` | `packages/contracts/tests/contract.test.ts` | 20 | PASS |
| `@relay/local-runtime` | `apps/local-runtime/tests/local-runtime.test.ts` | 19 | PASS |
| `@relay/agent-adapters` | `packages/agent-adapters/tests/agent-adapters.test.ts` | 6 | PASS |
| `@relay/mcp-server` | `apps/mcp-server/tests/mcp-server.test.ts` | 4 | PASS |
| **Total** | | **49** | **PASS** |

## Covered Scenarios

### Coding Agent Adapters (`@relay/agent-adapters`)
- Safe executable discovery (PATH lookup, explicit override, missing binary, relative override rejection).
- Honest probe states: `UNAVAILABLE`, `CONFIGURATION_REQUIRED`, `ERROR`, `AVAILABLE` (`env_key_present_unverified`).
- Real subprocess execution through `ProcessSupervisor` for `ClaudeCodeAdapter` (JSON), `CodexAdapter` (JSONL + `--sandbox read-only`), and `GeminiCliAdapter` (JSON) using deterministic `#!/usr/bin/env node` fake executable fixtures.
- Secret isolation & redaction (`sk-ant-api03-...`, `sk-proj-...`, `AIza...`) verified across reports, `audit_log`, and `execution_events`.
- Error classification (`rate_limited`, `quota_exceeded`, `auth_required`), timeout termination, supervisor cancellation, and `maxOutputBytes` truncation.
- Duplicate execution guard rejecting concurrent dispatch for the same task.
- Full `TaskExecutionPipeline` run with real temporary git repository diff collection, passing acceptance gate (`completed`), failing acceptance gate on exit code `0` (`escalated`, NOT `completed`), high-risk approval pause (`awaiting_approval`), and `requestCorrection()` preserving original task history.

### Operational MCP Server (`@relay/mcp-server`)
- Tool discovery matches all 9 exact canonical tool names from `MCP_TOOL_REGISTRY`.
- Full end-to-end flow over `@modelcontextprotocol/sdk` `Client` + `InMemoryTransport`: `list_authorized_projects`, `list_available_agents`, `submit_task`, pipeline execution, `get_task_status`, `get_agent_report` (secret redacted), `get_code_diff` (real git diff), `get_test_results`, `request_correction`, and `get_task_history` (`limit` + `cursor`).
- Safe rejection of unauthorized project IDs, out-of-scope `workingDir`, missing tasks (`not_found`), high-risk task approval gating (`push` -> `awaiting_approval`), and `mcp_client` audit logging.
- Optional loopback HTTP transport refuses `0.0.0.0`, rejects missing Bearer token (`401`), and rejects cross-origin browser requests (`403`).

### Real Stdio Subprocess Smoke Test
- Spawned `node apps/mcp-server/dist/cli.js` using official `StdioClientTransport`.
- Verified `toolCount: 9` matching exact canonical names.
- Verified `list_available_agents` honestly reported `claude-code`, `codex`, and `gemini-cli` as `not_installed` on this host (no CLIs installed).
- Verified `list_authorized_projects` returned `[]` when `RELAY_AUTHORIZED_PROJECTS` is unset.

## Not Verified on This Host
- Real Claude Code (`claude`), OpenAI Codex (`codex`), and Gemini (`gemini`) CLI invocations — binaries are **not installed** in this container.
- Live cloud ChatGPT ↔ local MCP connectivity — requires a supported bridge/connector outside Phase 2 scope.
- Windows runtime execution, Job Object termination, NTFS ACLs, and DPAPI — **NOT RUN — WINDOWS ENVIRONMENT REQUIRED**.
