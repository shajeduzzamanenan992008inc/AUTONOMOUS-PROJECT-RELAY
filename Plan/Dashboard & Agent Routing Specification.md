# AUTONOMOUS-PROJECT-RELAY — Dashboard & Agent Routing Specification

**Document Type:** Master Project Plan Addendum  
**Status:** Approved functional specification  
**Applies To:** Windows Desktop Application and its integrated Web Dashboard  
**Parent Plan:** [Project Plan.md](./Project%20Plan.md)

This document adds the approved Dashboard navigation, functional responsibilities, and manually controlled ChatGPT-connection-to-agent routing requirements to the AUTONOMOUS-PROJECT-RELAY project plan. It defines dashboard scope and behavior; it does not claim that these features are already implemented.

---

## 1. Dashboard Product Boundary

The Dashboard is the authenticated control and monitoring interface for AUTONOMOUS-PROJECT-RELAY. It is part of the Windows desktop-based product and is not a separate mobile application.

The Dashboard must provide controls and visibility for:
- ChatGPT/MCP and local runtime connectivity.
- Coding-agent availability and configuration.
- User-defined ChatGPT connection to AI-agent bindings.
- Project-isolated prompt delivery.
- Agent execution monitoring.
- Agent response and evidence retrieval.
- Execution controls and recovery.
- Notifications, security, and system configuration.

The Dashboard must not silently become a second planning brain. ChatGPT remains responsible for planning, authoring prompts, reviewing returned evidence, and deciding the next instruction within the supported ChatGPT tool/session flow. Relay transports prompts, coordinates authorized local agent execution, stores execution state and evidence, and returns reports. Coding agents perform the coding and testing work.

The Dashboard must not imply that it can independently inject messages into an inactive ChatGPT conversation. Report retrieval and return-to-ChatGPT status must reflect actual supported tool calls and connection capabilities.

## 2. Main Navigation — 12 Sections

### 2.1 Overview
A system-wide operational summary:
- Runtime online/offline/starting/stopped state.
- MCP server and ChatGPT connection health.
- Connected and available coding agents.
- Active, queued, completed, failed, and blocked executions.
- Current execution and its delivery/execution state.
- Recent system events and alerts.
- Resource and health indicators where available.

All metrics must come from persisted runtime state or live health checks. Illustrative or unavailable values must never be presented as live facts.

### 2.2 Connection Center
Manage and diagnose communication endpoints:
- Configured ChatGPT/MCP connection profiles.
- MCP server status and endpoint information.
- Local runtime status.
- Authentication and authorization status.
- Connection health and last successful communication.
- Test connection and reconnect actions.
- Connection diagnostics and sanitized logs.

A connection profile represents a real supported integration endpoint/configuration. The UI must not claim to bind to an arbitrary ChatGPT browser tab or conversation unless the integration actually supports that capability.

### 2.3 AI Agent Manager
Manage supported coding agents:
- Claude Code.
- OpenAI Codex CLI.
- Gemini CLI.
- Custom compatible local agents.

For each agent show:
- Installed/discovered/available status.
- Executable path and version.
- Configuration and permitted capabilities.
- Enable/disable state.
- Test availability/connection action.
- Active executions and recent execution history.
- Sanitized health and error information.

Do not imply that an agent is installed or connected until verified by the runtime.

### 2.4 Agent Routing & Binding
Provide explicit, user-controlled mapping between a ChatGPT/MCP connection profile, a project, and an AI coding agent.

Required capabilities:
- Create, inspect, edit, enable, disable, and remove a binding.
- Select the project.
- Select the ChatGPT/MCP connection profile.
- Select the assigned AI agent.
- Choose an exclusive or manual-confirmation routing policy.
- Display binding conflicts and unavailable targets.
- Show binding history and audit events.
- Require explicit confirmation for material binding changes.
- Show the effective route before dispatch.

**Default policy:** Exclusive project binding. A prompt for a project may be delivered only to the agent explicitly assigned to that project and connection profile. If the binding is missing, disabled, ambiguous, or invalid, block dispatch and explain why. Never silently select a different agent.

A user may assign different agents to different projects and may use multiple agents concurrently across different projects. Reuse of one agent across projects is allowed only with execution-level context isolation, distinct project identity, authorized working directory, and safe workspace/process coordination.

### 2.5 Prompt Relay Center
Transport prompts authored by ChatGPT; this section is not a prompt authoring or prompt-generation interface.

Display and manage:
- Incoming prompt envelope and sanitized preview.
- Project, connection profile, assigned agent, task, and execution identifiers.
- Binding validation result.
- Delivery queue and delivery state.
- Pending, delivered, rejected, and failed deliveries.
- Retry of eligible failed deliveries.
- Delivery history and timestamps.

The prompt must be rejected before dispatch if its project/connection/agent tuple does not match an active authorized binding.

### 2.6 Execution Monitor
Observe and control authorized agent processes:
- Queued, starting, running, waiting, completed, failed, cancelled, and interrupted states.
- Live or refreshed sanitized output/logs.
- Agent and process identity.
- Project and execution identity.
- Start time, elapsed time, and exit status.
- Pause, resume, and stop actions where supported.
- Timeout, crash, stalled-process, API-limit, and network-disconnect alerts.

Process controls must operate only on the selected authorized execution and must not affect unrelated projects or agent processes.

### 2.7 Response & Report Center
Present agent outputs and execution evidence:
- Agent report and execution summary.
- Changed/created/deleted file manifest.
- Git diff and Git status evidence.
- Build and test results, including skipped tests.
- Sanitized stdout/stderr and error logs.
- Exit code and execution metadata.
- Report history and comparison.
- Return-to-ChatGPT/tool-retrieval status.

The Dashboard must distinguish agent-reported success from verified evidence and from ChatGPT's review decision. It must not label a task or project successful solely because an agent claims completion.

### 2.8 Execution Control
Expose the user's execution controls:
- Continuous Project Mode.
- Task Completion Mode.
- Current mode and scope summary.
- Start, pause, resume, and stop controls.
- Retry limits and current retry count.
- Approval-required/paused state.
- Current execution-loop state.

Mode and scope are determined by the user's instruction and the supported ChatGPT/runtime workflow. The Dashboard must not silently expand scope. Task Completion Mode stops after the requested task and necessary permitted dependencies are complete; Continuous Project Mode continues only within the user's authorized project goal and configured permissions.

### 2.9 Recovery & Event Center
Show reliability and recovery information:
- Agent crash and process-exit events.
- API/rate-limit events.
- Network and MCP connection failures.
- Interrupted execution and checkpoint state.
- Retry and recovery history.
- Resume eligibility and resume outcome.
- Stalled execution alerts.
- Security and authorization events.

Recovery must preserve project, execution, binding, and task identity. It must not resume an execution under a different agent or project without an explicit authorized change.

### 2.10 Notification Center
Provide notification preferences and delivery history for independent channels:
- Desktop notification ON/OFF.
- Desktop sound ON/OFF.
- Sound volume (0–100%).
- Telegram notification ON/OFF.
- Optional sound selection and event preferences, where supported.
- Test notification actions.
- Completion, failure, crash, stalled, approval, and recovery notification history.

**Independence requirement:** Disabling desktop sound must not disable desktop visual notifications or Telegram. Disabling desktop notifications must not disable sound or Telegram. Disabling Telegram must not affect desktop channels.

Completion messages should include project name, task name, completion status, review/testing status, remaining requested tasks, and a report reference when safely available. Failure events must never produce success notifications. Delivery must be idempotent to prevent duplicate notifications for the same event.

Telegram tokens and other secrets must use secure credential storage and must never be committed to source control or exposed in logs.

### 2.11 Security & Permissions
Provide visibility and configuration for:
- MCP authentication and authorization.
- Secure credential storage status.
- Agent execution permissions.
- Authorized project working directories.
- Per-project and per-agent permissions.
- Destructive-operation approval policy.
- Access control.
- Audit log inspection.
- Security alerts.

The Dashboard must not expose the local runtime publicly by default. Remote access requires an explicitly configured secure transport and authentication.

### 2.12 System Settings
Provide application and runtime configuration:
- Runtime and MCP configuration.
- Agent executable/configuration settings.
- Connection profile management.
- Timeout and retry defaults.
- Storage and retention settings.
- Backup and recovery settings.
- Application version and diagnostics.
- Update settings.

Secrets must be masked in the UI. Configuration changes must be validated and audited.

---

## 3. Project-Isolated AI Agent Routing — Mandatory Requirements

This section defines a mandatory routing safety boundary.

### 3.1 Binding Identity

Every active binding must contain, at minimum:
- `binding_id`
- `project_id`
- `chat_connection_id`
- `agent_id`
- `routing_policy`
- `enabled`
- `created_at`
- `updated_at`
- `created_by` or equivalent audit actor

Every dispatched prompt/execution envelope must carry:
- `project_id`
- `chat_connection_id`
- `agent_id`
- `binding_id`
- `task_id`
- `execution_id`
- `prompt_id` or immutable prompt version

### 3.2 Pre-Dispatch Enforcement

Before any prompt is delivered, the runtime must verify:
1. The project is authorized and active.
2. The connection profile is configured and authenticated.
3. The binding exists, is enabled, and matches the exact project and connection profile.
4. The assigned agent is available and permitted.
5. The execution working directory belongs to the authorized project.
6. The prompt envelope identifiers match the binding.
7. The selected routing policy permits the dispatch.

Any mismatch must fail closed. The system must block delivery, record a sanitized audit event, and display a clear reason. No fallback to another agent is permitted unless the user explicitly configured and approved that exact fallback route.

### 3.3 Cross-Project Isolation

- A prompt belonging to Project A must never be delivered to Project B's assigned agent route.
- Project queues and execution state must be scoped by project identity.
- Agent processes must receive only the authorized project working directory and task context.
- Concurrent executions must not share mutable workspace state unless explicitly coordinated.
- Use isolated workspaces or Git worktrees where necessary.
- Reports, diffs, logs, artifacts, and notifications must retain the originating project and execution identifiers.
- A report must never be attached to another project's task.
- Binding changes must not silently reroute already-running executions.
- Reassignment of a running execution requires a deliberate stop/recovery/re-dispatch procedure and explicit authorization.

### 3.4 Multiple-Agent and Multiple-Project Operation

The system may execute multiple agents concurrently for separate projects or explicitly authorized independent tasks. Each execution must retain its own immutable routing tuple and isolated context. Shared-agent concurrency must be controlled to prevent working-directory collisions, process confusion, and cross-project data exposure.

### 3.5 Manual Control and Auditability

The user must be able to see:
- Which connection profile is bound to each project.
- Which agent is assigned.
- Which routing policy is active.
- Which route will receive the next prompt.
- Why a prompt was blocked.
- Who/what changed a binding and when.

The effective route must be visible before dispatch. Changes must be auditable and must not silently alter the route of queued or running work.

---

## 4. Dashboard UX and Operational Requirements

- Use a consistent professional desktop-first interface.
- Provide persistent navigation for the 12 sections.
- Show global runtime/connection health without fabricating status.
- Use clear status labels and accessible visual distinctions.
- Provide search/filtering for executions, reports, events, and bindings.
- Confirm destructive or scope-changing actions.
- Display loading, empty, unavailable, and error states.
- Ensure all controls invoke real backend operations; no decorative controls presented as functional.
- Keep sensitive values masked and redact secrets from logs.
- Preserve keyboard accessibility and responsive layouts suitable for the integrated desktop web view.

## 5. Data and API Requirements

The persistence model and authenticated runtime API must support:
- Connection profiles.
- Agent records and configurations.
- Project-agent bindings.
- Routing policy and binding audit history.
- Prompt envelopes and delivery attempts.
- Executions and process state.
- Reports, diffs, test results, and evidence references.
- Notification preferences and idempotent delivery records.
- Security policies and audit events.

All writes must validate ownership and relationships server-side. UI-only checks are insufficient. Project/connection/agent binding validation must be enforced in the runtime immediately before dispatch.

## 6. Dashboard Acceptance Criteria

- [ ] All 12 navigation sections are present and documented.
- [ ] Overview reflects real runtime state and clearly marks unavailable data.
- [ ] Connection Center can test and display supported connection profiles.
- [ ] Agent Manager discovers and reports actual agent availability.
- [ ] Users can manually create and edit project-specific connection-to-agent bindings.
- [ ] Exclusive routing is the default policy.
- [ ] Missing or mismatched bindings block prompt dispatch.
- [ ] A Project A prompt cannot be delivered through Project B's binding.
- [ ] Multiple agents can work concurrently without cross-project context leakage.
- [ ] Binding changes do not silently reroute running executions.
- [ ] Prompt Relay Center shows delivery state and route identity.
- [ ] Execution Monitor controls only the selected authorized execution.
- [ ] Response & Report Center preserves project/task/execution provenance.
- [ ] Execution Control supports both specified modes without unauthorized scope expansion.
- [ ] Recovery preserves execution and binding identity.
- [ ] Desktop sound, desktop notifications, and Telegram have independent controls.
- [ ] Duplicate completion notifications are prevented.
- [ ] Security settings and audit events are available.
- [ ] System Settings validates configuration and masks secrets.
- [ ] Backend authorization and routing checks are tested, not merely UI behavior.
- [ ] Dashboard integration tests cover wrong-agent routing, cross-project isolation, concurrent agents, agent unavailability, and binding changes during execution.

## 7. Implementation Notes

This is a functional specification, not an implementation report. Each feature must be implemented against the existing repository architecture, with tests and evidence. Existing working code and unrelated files must be preserved. Do not claim a section is complete until its backend behavior, UI behavior, security boundaries, and applicable tests have been verified.
