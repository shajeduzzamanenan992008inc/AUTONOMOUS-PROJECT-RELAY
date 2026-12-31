# AUTONOMOUS-PROJECT-RELAY

> An autonomous AI-assisted software engineering orchestration system for Windows.
> **Status: FOUNDATION ONLY — architecture and design phase. No application code yet.**

## What is this?

`AUTONOMOUS-PROJECT-RELAY` (internal codename `relay`) is a local orchestration layer that lets a
planning agent (ChatGPT, via MCP, when connected) dispatch coding tasks to a selected local coding
agent (Claude Code, Codex, Gemini CLI), supervise that agent inside an **explicitly authorized
project directory**, collect evidence (logs, diffs, test results), and return it to the planner for
review — all without giving any agent unrestricted filesystem, shell, or credential access.

The intended workflow:

1. User gives an instruction to ChatGPT.
2. ChatGPT prepares an implementation plan and coding task.
3. ChatGPT communicates with RELAY through its MCP integration.
4. RELAY securely forwards the task to a selected local coding agent.
5. The coding agent works inside the authorized project directory.
6. RELAY collects execution status, logs, code changes, test results, and reports.
7. ChatGPT retrieves and reviews the results.
8. If corrections are necessary, another task can be dispatched.
9. The workflow continues according to the authorized task scope.
10. When all acceptance criteria pass, the workflow stops and notifies the user.

## Product surfaces

| Surface | Description |
|---|---|
| Windows Desktop App (Electron) | Project selection, agent connection management, task monitoring, history, settings, notifications/sound. |
| Web Dashboard (React) | Project overview, task/agent status, reports, logs/history, configuration. |
| RELAY MCP Server | MCP tools for task submission, status, reports, diffs, test results, corrections, history. |
| RELAY Local Runtime | Executes approved agent jobs in authorized directories; supervises processes; persists state. |
| Coding Agent Adapters | Extensible adapters for Claude Code, Codex, Gemini CLI, and others. |

> **Platform:** Windows 10 / Windows 11. **Not** Android, iOS, or macOS. Final distribution is a
> Windows Installer (`.exe`).

## Current state (this repository)

- **No application code exists yet.** This is the foundation/architecture phase.
- The repository contains a **generic GitHub engineering kit** under [.github/](.github/) — a
  domain-neutral governance framework (agents, instructions, runbooks, prompts, profiles). It is
  preserved untouched; it is not product-specific.
- This phase produced the **design documentation** under [docs/](docs/) (see below). No implementation,
  no deployment, no Git commits, no GitHub push.

## Documentation index

| Document | Purpose |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Component architecture, module boundaries, system context, execution modes. |
| [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phased implementation plan (Phase 0–10) with exit criteria. |
| [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) | Security design: authorization, command policy, prompt-injection defense, secrets, threat model. |
| [docs/COMPONENT_INTERFACES.md](docs/COMPONENT_INTERFACES.md) | Typed contracts between Desktop, Dashboard, MCP Server, Runtime, and Adapters. |
| [docs/TASK_LIFECYCLE.md](docs/TASK_LIFECYCLE.md) | Task state machine, acceptance gating, retry/escalation, workflow state, recovery. |
| [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md) | Technology selections with trade-offs and documented integration constraints. |

Each doc is self-contained; there is **no duplication** across them — cross-references point to the
authoritative source.

## Key design facts

- **Single orchestrator.** One Task Orchestration Engine owns all task state. No competing schedulers.
- **Evidence before completion.** A task reaches `completed` only when acceptance criteria are
  verifiably satisfied by collected evidence.
- **Deny-by-default security.** Explicit project-directory authorization, no unrestricted filesystem,
  no unauthorized shell commands, secret management, prompt-injection protection, approval for
  high-risk operations.
- **Two execution modes:** Continuous Project Mode and Task Completion Mode, with bounded retries and
  escalation. Scope is never expanded without authorization.
- **No mandatory OpenAI API access.** RELAY orchestrates local agents; ChatGPT is the planner/reviewer
  when an MCP-connected client is active. RELAY does **not** create or resume ChatGPT conversations
  (that is not an MCP server capability). See `docs/TECHNICAL_DECISIONS.md` §7.

## Repository layout

```text
AUTONOMOUS-PROJECT-RELAY/
├── README.md
├── docs/                       # design documentation (this phase)
├── .github/                    # pre-existing generic engineering kit — preserved
└── packages/                   # (future) contracts, mcp-server, local-runtime,
                                #   adapters, dashboard, desktop
```

## Next step

Implement **Phase 0** of the roadmap: initialize the pnpm + TypeScript workspace and create
`packages/contracts` with shared type definitions and MCP tool schemas. See
[docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md).

## Not yet true (do not assume)

- No MCP server is implemented or connected.
- No ChatGPT integration is verified.
- No coding agent adapter has run against a real project.
- No Windows installer exists.
- No security certification has been performed.

These are design goals; they become true only as phases complete and are verified.
# AUTONOMOUS-PROJECT-RELAY
