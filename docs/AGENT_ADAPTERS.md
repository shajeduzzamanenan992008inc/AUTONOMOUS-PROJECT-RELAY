# Coding Agent Adapters (`@relay/agent-adapters`)

Phase 2 implements a real, extensible coding agent adapter layer inside `packages/agent-adapters` (`@relay/agent-adapters`).

## Adapter Architecture

All adapters implement the shared `CodingAgentAdapter` interface via `BaseCliAgentAdapter`:

- **`probe(env?)`**: Resolves the real canonical executable path via `findExecutableOnPath()` (`fs.realpathSync` + executable bit check on POSIX, no shell), runs a bounded 5-second version probe via `execFile(..., { shell: false, windowsHide: true })`, and checks presence (never value) of required provider API key environment variables.
- **`registerPolicyTemplates(runtime, probeResult)`**: Registers explicit `CommandTemplate` entries in `CommandExecutionPolicy` pinned to the canonical executable path, with `promptArgIndices` isolating opaque multi-line prompts from strict metacharacter checks and `inheritedSecretEnvKeys` forwarding provider API keys strictly to `spawn()` without persisting them.
- **`buildExecutionCommand(request)`**: Produces the exact non-interactive CLI flags and command template ID for `read` vs `write` risk levels.
- **`parseOutput(stdout, stderr)`**: Parses structured JSON or JSONL output into a sanitized summary and optional `structuredSessionId`.
- **`execute(runtime, request)`**: Re-probes availability, sanitizes prompt text, dispatches strictly through `runtime.supervisor.execute()`, emits bounded `task.output` events, classifies failures, and returns a redacted `AgentExecutionReport`.

## Supported Real CLI Adapters

| Adapter | Agent ID | Binary | Override Env | Probe Command | Non-Interactive Exec Flags | Auth Env Var Check | Output Format |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ClaudeCodeAdapter` | `agent_claude-code` | `claude` | `RELAY_CLAUDE_BIN` | `claude --version` | `claude -p <prompt> --output-format json` | `ANTHROPIC_API_KEY` | JSON envelope (`result`, `session_id`) |
| `CodexAdapter` | `agent_codex` | `codex` | `RELAY_CODEX_BIN` | `codex --version` | `codex exec --json --sandbox <read-only\|workspace-write> <prompt>` | `OPENAI_API_KEY` | JSONL stream (`thread_id`, `item.text`) |
| `GeminiCliAdapter` | `agent_gemini-cli` | `gemini` | `RELAY_GEMINI_BIN` | `gemini --version` | `gemini -p <prompt> --output-format json` | `GEMINI_API_KEY` or `GOOGLE_API_KEY` | JSON envelope (`response`, `session_id`) |

Only documented CLI flags are used. No speculative flags are passed.

## Availability States

Adapters honestly report one of:

- `UNAVAILABLE`: Binary not found or explicit override path invalid/non-executable.
- `ERROR`: Binary exists but version probe failed or timed out.
- `CONFIGURATION_REQUIRED`: Binary exists and version probe succeeded, but no required API key environment variable is set.
- `AVAILABLE`: Binary exists, version probe succeeded, and at least one required API key env var is present (**note:** presence does NOT prove remote provider auth validity; status records `authStatus: "env_key_present_unverified"`).
- `BUSY`: Managed by `AgentRegistry` while executing a task.
- `INSTALLED`, `AUTHENTICATION_REQUIRED`, `RATE_LIMITED`: Defined in the status union for lifecycle/runtime classification.

## Host Environment Verification Status

On this Linux verification host (`v22.24.0`, no `.git`), `claude`, `codex`, and `gemini` are **not installed** and accurately report `UNAVAILABLE` (`status: "not_installed"` in MCP `list_available_agents`). All adapter execution tests ran against deterministic `#!/usr/bin/env node` fake executable fixtures; real provider-backed CLI runs remain **NOT VERIFIED — CLIs NOT INSTALLED**.

## Authoritative `AgentRegistry` & `TaskExecutionPipeline`

- **`AgentRegistry`** is the single authoritative registry managing adapter registration, `probeAll(runtime)` (emitting `agent.detected`, `agent.available`, `agent.unavailable`), busy/idle tracking, capability filtering, `selectAgent()`, and `listAsAgentInfo()`.
- **`TaskExecutionPipeline`** executes the complete task lifecycle:
  1. Verifies project authorization.
  2. Evaluates queue dependencies and approval gates (pausing high-risk tasks in `awaiting_approval` and emitting `task.approval_required`).
  3. Selects an available agent and marks it busy.
  4. Runs `adapter.execute()` strictly through `ProcessSupervisor`.
  5. Handles cancellation, timeout, blocked, and failed runs with classified `TaskError` records.
  6. On exit code `0`, collects a **real** unified git diff via `collectGitDiff()` (returning `null` outside git repos or when clean — never fabricated) and optional verification results from an injected `verificationRunner`.
  7. Persists evidence via `engine.recordEvidence()`.
  8. Transitions through `running -> collecting_evidence -> reviewing` and calls the mandatory `engine.reviewAndComplete()` gate. Exit code `0` alone **never** marks a task `completed`.
  9. Emits `task.verification_completed` and `task.completed` / `task.failed`.
- **`requestCorrection()`** creates a new linked task preserving the original task's history (`[correction_of:<baseTaskId>]` and `task.correction_requested` event), adding a hard `dependsOn` edge only when the base task is `completed` so corrections on failed/escalated tasks are not deadlocked.
