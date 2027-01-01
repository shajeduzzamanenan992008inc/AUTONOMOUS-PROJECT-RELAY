# AUTONOMOUS-PROJECT-RELAY

### The Intelligent Bridge Between AI Planning and Autonomous Software Development

**Project Type:** Windows Desktop Application with Integrated Web Dashboard  
**Architecture:** Local Runtime + MCP Integration + AI Coding Agent Adapters  
**Primary Interface:** Desktop Dashboard and ChatGPT MCP Connector  
**Primary Platform:** Windows  
**Project Status:** Active Development  
**Repository:** https://github.com/shajeduzzamanenan992008inc/AUTONOMOUS-PROJECT-RELAY

---

# 1. What Is AUTONOMOUS-PROJECT-RELAY?

AUTONOMOUS-PROJECT-RELAY is a Windows-based AI development communication and execution bridge designed to connect ChatGPT with external AI coding agents.

Its primary purpose is to eliminate repetitive manual work when developing software with multiple AI tools.

In a traditional AI-assisted development workflow, a developer often has to:

1. Explain a project or task to ChatGPT.
2. Ask ChatGPT to analyze the requirements.
3. Request an implementation prompt.
4. Copy that prompt manually.
5. Open another AI coding tool.
6. Paste the prompt into the coding agent.
7. Wait for the agent to modify the project.
8. Copy the agent's completion report.
9. Return to ChatGPT.
10. Paste the report, logs, and test results.
11. Ask ChatGPT to review the implementation.
12. Request another prompt if something is incomplete or incorrect.
13. Repeat the entire process.

This workflow is repetitive, time-consuming, and difficult to manage when multiple projects and AI agents are involved.

**AUTONOMOUS-PROJECT-RELAY is designed to automate the communication and execution-handling portion of this workflow.**

Instead of manually transferring information between tools, the system provides a structured bridge through which ChatGPT can communicate with authorized coding agents, receive their results, and continue the development workflow.

The system does not aim to replace ChatGPT or coding agents.

It connects them.

---

# 2. The Main Vision

The long-term vision is to create a reliable development environment where a human developer can work with ChatGPT as the primary technical intelligence while delegating implementation work to external coding agents.

The developer provides the project goal and authorizes the scope.

ChatGPT handles the intellectual and decision-making responsibilities.

AUTONOMOUS-PROJECT-RELAY handles communication, execution transport, state management, and evidence collection.

External coding agents perform the actual software development work.

The overall system follows this principle:

**One Brain. One Communication Bridge. Multiple Specialized Workers.**

The responsibilities are intentionally separated.

---

# 3. Core System Components

The architecture consists of four primary components.

## 3.1 ChatGPT — The Brain

ChatGPT is the primary planning and decision-making intelligence.

Its responsibilities include:

- Understanding the developer's requirements.
- Analyzing the project.
- Reading project documentation and existing architecture.
- Identifying implementation requirements.
- Creating detailed development plans.
- Writing implementation prompts.
- Deciding which task should be executed next.
- Reviewing coding-agent reports.
- Analyzing Git diffs and test results.
- Identifying incomplete implementations.
- Writing correction prompts.
- Determining whether a task has actually been completed.
- Deciding whether development should continue or stop.

ChatGPT is responsible for the reasoning and development decisions.

**AUTONOMOUS-PROJECT-RELAY must not independently become a second planning brain or replace ChatGPT's review authority.**

## 3.2 AUTONOMOUS-PROJECT-RELAY — The Communication Bridge

Relay is the central communication and execution infrastructure.

Its responsibilities include:

- Receiving authorized requests through MCP.
- Identifying the correct project and agent.
- Validating project and agent authorization.
- Delivering prompts to the selected coding agent.
- Managing execution requests and their states.
- Collecting execution reports.
- Collecting Git diffs and changed-file information.
- Collecting test results and execution logs.
- Preserving execution history and evidence.
- Returning information to ChatGPT through MCP tools.
- Managing failures, interruptions, and recovery.
- Providing a dashboard for monitoring and controlling the system.
- Sending configured completion and failure notifications.

Relay transports information and manages execution infrastructure.

It does not independently invent development requirements, generate implementation prompts, or make final architectural decisions.

## 3.3 External AI Coding Agents — The Workers

External coding agents perform implementation tasks.

Potential integrations include:

- Claude Code
- OpenAI Codex CLI
- Gemini CLI
- Other compatible AI coding agents.
- Future custom coding-agent integrations.

Their responsibilities include:

- Reading authorized project files.
- Understanding the supplied implementation prompt.
- Writing and modifying source code.
- Creating or updating tests.
- Running development commands.
- Fixing implementation errors.
- Generating reports.
- Providing Git diffs and test evidence.

Each agent must operate only within its authorized project and working directory.

## 3.4 Dashboard — The Control and Monitoring Interface

The dashboard provides a centralized interface for managing and observing the system.

It allows the developer to:

- Monitor runtime health.
- Configure agent connections.
- Manage project authorization.
- Configure ChatGPT connection profiles.
- Bind projects and ChatGPT connections to specific agents.
- Monitor prompt delivery.
- Observe running executions.
- Inspect reports and Git diffs.
- Review errors and recovery events.
- Configure notifications.
- Manage security settings.

The dashboard is a control and monitoring interface, not an independent AI planning system.

---

# 4. How the Complete System Works

The intended development workflow is described below.

## Step 1 — Developer Defines the Goal

The developer explains the desired project or task to ChatGPT.

Examples:

- Build a complete authentication system.
- Fix a specific database migration issue.
- Implement a dashboard module.
- Improve application security.
- Complete an unfinished project phase.

ChatGPT analyzes the requirements and determines the appropriate scope.

## Step 2 — ChatGPT Creates an Implementation Prompt

ChatGPT prepares a structured prompt containing:

- Project identity.
- Task identity.
- Objective.
- Requirements.
- Authorized working directory.
- Implementation instructions.
- Technical constraints.
- Expected deliverables.
- Acceptance criteria.
- Testing requirements.

ChatGPT remains responsible for creating this prompt.

Relay must not silently rewrite it into a different task.

## Step 3 — Prompt Is Sent Through the MCP Connector

The ChatGPT Bridge communicates with the Relay MCP Server.

The MCP request identifies the intended project, connection, agent, task, execution, and prompt version.

The Relay runtime validates the request before dispatch.

A request must never be delivered merely because an agent happens to be available.

## Step 4 — Relay Selects the Authorized Agent

Relay checks the project's explicit Agent Binding.

For example:

| Project | ChatGPT Connection | Assigned Agent |
|---|---|---|
| Project A | Connection A | Claude Code |
| Project B | Connection B | Codex CLI |
| Project C | Connection C | Gemini CLI |

These are illustrative assignments.

The actual assignments are configured by the developer.

If the correct binding is missing, disabled, ambiguous, or invalid, Relay must block dispatch.

It must never silently send a prompt to another agent.

## Step 5 — Coding Agent Executes the Task

The selected agent receives the authorized prompt and works inside the permitted project directory.

Depending on its permissions, it may:

- Read files.
- Create files.
- Modify source code.
- Run tests.
- Execute build commands.
- Inspect project dependencies.
- Generate implementation reports.

Relay monitors the execution and records its state.

## Step 6 — Relay Collects the Results

After execution, Relay collects available evidence:

- Agent completion report.
- Execution status.
- Git diff.
- Git status.
- Changed files.
- Test results.
- Build results.
- Standard output.
- Standard error.
- Exit code.
- Execution logs.
- Report and artifact references.

The system must distinguish between an agent's claim of success and independently verified evidence.

An agent saying "completed" does not automatically mean the task is complete.

## Step 7 — ChatGPT Retrieves and Reviews the Results

ChatGPT requests the available results through MCP tools.

It analyzes:

- Whether the requested implementation exists.
- Whether the requirements were followed.
- Whether tests passed.
- Whether the Git diff is correct.
- Whether security was preserved.
- Whether any requested functionality remains incomplete.

ChatGPT makes the next decision.

## Step 8 — PASS or FAIL

There are two primary outcomes.

**PASS**

If the implementation satisfies the requested requirements and the available evidence supports completion, ChatGPT can approve the task and prepare the next prompt.

**FAIL**

If something is incomplete or incorrect, ChatGPT prepares a correction prompt.

Relay delivers the correction prompt to the same authorized project route, subject to the execution and binding rules.

## Step 9 — Continue Until the Authorized Goal Is Complete

The workflow can repeat without requiring the developer to manually copy and paste every report and prompt.

The loop continues according to the selected execution mode and authorized scope.

---

# 5. Two Development Modes

The system supports two distinct operating modes.

## 5.1 Continuous Project Mode

This mode is intended for developing an entire project or completing a larger authorized project goal.

Example:

"Complete the entire AUTONOMOUS-PROJECT-RELAY project according to its approved requirements."

In this mode:

1. ChatGPT analyzes the complete authorized scope.
2. ChatGPT divides the work into implementation tasks.
3. Relay dispatches each approved prompt.
4. Coding agents execute the assigned work.
5. Relay collects evidence.
6. ChatGPT reviews the results.
7. ChatGPT prepares the next task or correction.
8. The workflow continues until the authorized project requirements are completed and verified.

The workflow must not stop merely because one individual module is finished.

It should continue through the authorized remaining requirements.

## 5.2 Task Completion Mode

This mode is intended for a specific task, bug, feature, or module.

Example:

"Fix the Windows process supervisor cancellation bug."

In this mode:

1. ChatGPT analyzes the specific issue.
2. ChatGPT prepares an implementation prompt.
3. Relay sends it to the assigned agent.
4. The agent performs the requested work.
5. Relay collects the evidence.
6. ChatGPT reviews the result.
7. Corrections are requested if necessary.
8. The workflow stops when the requested task is complete.

The system must not use a small task as permission to implement unrelated features.

## Automatic Mode Detection

The intended mode can be inferred from the developer's instructions.

However, ambiguous scope or conflicting instructions must be clarified rather than interpreted as unlimited authorization.

---

# 6. Project-Isolated AI Agent Routing System

This is one of the most important security and reliability features.

The system may operate multiple projects and multiple coding agents concurrently.

Without strict routing, a prompt intended for one project could accidentally reach an agent working on another project.

That is unacceptable.

## 6.1 Manual Agent Assignment

The developer must be able to explicitly configure which agent belongs to which project and ChatGPT connection.

The core mapping is:

- `project_id`
- `chat_connection_id`
- `agent_id`
- `binding_id`

Every execution must preserve additional identity information:

- `task_id`
- `execution_id`
- `prompt_id` or immutable prompt version.

## 6.2 Exclusive Binding

The default routing policy is Exclusive Binding.

An execution must use its explicitly assigned agent.

If that agent is unavailable, the execution must fail safely or enter an appropriate waiting state.

Relay must not silently choose another available agent.

An alternative agent may only be used through an explicitly configured and authorized fallback policy.

## 6.3 Manual Confirmation

An optional Manual Confirmation policy may require the developer to approve the effective route before dispatch.

The dashboard should clearly show:

- Project.
- ChatGPT connection.
- Assigned agent.
- Binding.
- Execution.
- Working directory.

## 6.4 Cross-Project Isolation

Project A must never receive Project B's prompt or execution context.

The system must enforce:

- Project-specific queues.
- Project ownership validation.
- Agent authorization.
- Working-directory restrictions.
- Execution provenance.
- Report provenance.
- Evidence provenance.
- Notification provenance.

Concurrent execution across different projects must not create shared mutable workspace conflicts.

Isolated workspaces or Git worktrees should be used where necessary.

## 6.5 Binding Changes

Changing a binding must not silently reroute queued or running executions.

Running executions must not be reassigned automatically.

Any reassignment must follow a deliberate stop, recovery, or re-dispatch procedure with explicit authorization.

All binding changes must be auditable.

---

# 7. MCP Integration — The ChatGPT Bridge

Model Context Protocol is the primary communication standard for connecting ChatGPT with Relay.

The MCP Server exposes structured tools through which ChatGPT can submit work and retrieve execution evidence.

The existing implementation includes these canonical capabilities:

1. `submit_task`
2. `get_task_status`
3. `get_agent_report`
4. `get_code_diff`
5. `get_test_results`
6. `request_correction`
7. `get_task_history`
8. `list_authorized_projects`
9. `list_available_agents`

The actual tool contracts must be checked against the repository.

Future capabilities may be introduced when justified by approved requirements.

## Important Communication Limitation

A local MCP server cannot automatically send a message into an inactive ChatGPT conversation.

Relay does not independently control ChatGPT's internal conversation flow.

Instead, ChatGPT calls the connected MCP tools to retrieve reports, logs, and other execution results.

The MCP connection must use a supported, secure transport.

A cloud-hosted ChatGPT session cannot directly access an arbitrary localhost or local stdio endpoint without an appropriate supported connection or secure bridge.

---

# 8. Dashboard — Complete Functional Structure

The dashboard is intended to provide twelve major functional areas.

## 8.1 Overview

A centralized system health overview.

It displays:

- Runtime status.
- MCP connection status.
- Agent availability.
- Active executions.
- Queued executions.
- Completed executions.
- Failed executions.
- Current project activity.
- Recent events.
- System health indicators.

## 8.2 Connection Center

Manages ChatGPT and runtime connections.

Features:

- Connection profiles.
- MCP connection information.
- Authentication status.
- Connection health.
- Reconnection controls.
- Diagnostics.
- Connection history.

## 8.3 AI Agent Manager

Manages supported coding agents.

Features:

- Claude Code configuration.
- Codex CLI configuration.
- Gemini CLI configuration.
- Custom agent configuration.
- Executable path.
- Version detection.
- Availability checks.
- Enable/disable.
- Connection testing.

## 8.4 Agent Routing & Binding

Manages explicit project-to-agent assignments.

Features:

- Project selection.
- ChatGPT connection selection.
- Agent selection.
- Exclusive Binding.
- Manual Confirmation policy.
- Binding history.
- Conflict detection.
- Effective route preview.

## 8.5 Prompt Relay Center

Monitors prompts received through the MCP bridge.

Features:

- Prompt identity.
- Project identity.
- Task identity.
- Execution identity.
- Assigned agent.
- Delivery state.
- Delivery history.
- Retry information.

Relay displays and transports prompts; it does not independently author them.

## 8.6 Execution Monitor

Monitors coding-agent execution.

Possible states include:

- Queued.
- Starting.
- Running.
- Waiting.
- Completed.
- Failed.
- Cancelled.
- Interrupted.

Features:

- Execution logs.
- Start time.
- Duration.
- Process identity.
- Pause/resume where supported.
- Stop.
- Failure details.
- Recovery information.

## 8.7 Response & Report Center

Displays the results returned by coding agents.

Features:

- Agent reports.
- Git diffs.
- Changed files.
- Test results.
- Build results.
- Standard output.
- Standard error.
- Exit codes.
- Evidence references.
- Report provenance.

Agent-reported success and ChatGPT-verified success must remain separate states.

## 8.8 Execution Control

Provides controls for authorized execution workflows.

Features:

- Continuous Project Mode.
- Task Completion Mode.
- Start.
- Pause.
- Resume.
- Stop.
- Retry limits.
- Approval pause.
- Current execution state.
- Authorized scope visibility.

The dashboard controls execution infrastructure; ChatGPT makes planning and review decisions.

## 8.9 Recovery & Event Center

Displays failures and recovery events.

Features:

- Agent crash.
- Runtime crash.
- MCP communication failure.
- API limit.
- Network interruption.
- Execution timeout.
- Stalled execution.
- Recovery history.
- Checkpoint information.
- Resume eligibility.

Recovery must be safe and must not accidentally duplicate or misroute execution.

## 8.10 Notification Center

Manages notifications independently.

Three notification channels are required:

1. Desktop Sound.
2. Desktop Visual Notification.
3. Telegram Notification.

Each channel must have its own ON/OFF control.

Sound settings must not control visual or Telegram notifications.

Features:

- Desktop Sound ON/OFF.
- Desktop Notifications ON/OFF.
- Telegram Notifications ON/OFF.
- Sound Volume: 0–100%.
- Test notification.
- Notification history.
- Event preferences.

Completion messages should include the project name, task name, status, review/testing status, remaining authorized tasks, and report reference when available.

Failure events must never produce success notifications.

Duplicate notifications must be prevented.

Telegram credentials must be stored securely and never exposed in logs or committed files.

## 8.11 Security & Permissions

Provides centralized security management.

Features:

- MCP authentication.
- Authorized project directories.
- Agent permissions.
- Project-specific access control.
- Destructive-operation approval.
- Secure credential management.
- Audit logs.
- Execution authorization.
- Isolation monitoring.

Security enforcement must happen in the backend, not only in dashboard controls.

## 8.12 System Settings

Contains system-level configuration.

Features:

- Runtime settings.
- MCP settings.
- Agent settings.
- Connection profiles.
- Timeout configuration.
- Retry configuration.
- Storage management.
- Report retention.
- Backup and recovery.
- Diagnostics.
- Application version.
- Update information.

---

# 9. Execution Reliability and Recovery

The system must be designed for long-running development workflows.

External agents may fail for reasons outside Relay's control.

Examples include:

- Agent process crash.
- Network interruption.
- API rate limit.
- Authentication failure.
- Runtime restart.
- Operating-system interruption.
- Execution timeout.
- Unexpected agent termination.

Relay should preserve the execution state and available evidence.

Where safe, it should support:

- Bounded retry.
- Checkpoint recovery.
- Duplicate prevention.
- Execution resumption.
- Explicit approval pauses.
- Failure notification.
- Recovery history.

Repeated failures must not produce unlimited retries.

The system must distinguish a retry from a new execution and preserve the relationship between attempts.

It must not report a task as complete when the evidence is missing or the execution failed.

---

# 10. Security Architecture

Security is a fundamental requirement, not an optional feature.

The system may access source code, credentials, project files, and development environments.

Therefore, strict authorization is necessary.

Core principles:

1. Explicit project authorization.
2. Explicit agent assignment.
3. Fail-closed routing.
4. Authorized working-directory enforcement.
5. Safe process execution.
6. No unsafe shell invocation.
7. Secure credential storage.
8. Authentication for protected MCP operations.
9. Project-specific execution isolation.
10. Evidence integrity.
11. Auditability.
12. Human approval for sensitive operations.

Every execution should have a traceable identity.

The system must know which project, prompt, agent, binding, and execution produced each report and artifact.

---

# 11. Technical Architecture

The project uses a modular architecture.

Existing repository components include:

## Contracts Package

`@relay/contracts`

Defines shared data contracts and validation structures.

It provides a common language between the runtime, agent adapters, MCP server, and other modules.

## Local Runtime

`@relay/local-runtime`

Responsible for local execution infrastructure.

Responsibilities include:

- Project authorization.
- Execution management.
- Process supervision.
- Persistent state.
- Security enforcement.
- Evidence management.
- Runtime services.

## Agent Adapters

`@relay/agent-adapters`

Provides integration interfaces for external coding agents.

It allows different agents to be connected through a consistent execution interface.

## Autonomy Package

`@relay/autonomy`

Contains existing orchestration and related capabilities in the current repository.

Its future scope must be aligned with the approved product boundary.

The core product principle remains that ChatGPT owns planning, prompt creation, review, and next-task decisions.

## MCP Server

`@relay/mcp-server`

Exposes Relay capabilities through Model Context Protocol.

It is the communication interface used by ChatGPT to interact with the Relay runtime.

## Dashboard

The existing dashboard implementation provides a starting point for the future control and monitoring interface.

The complete twelve-section dashboard is a target specification, not a claim that every section has already been implemented.

## Desktop Application

The desktop component provides the Windows-facing application entry point and access to the integrated dashboard and local runtime.

The final desktop framework and packaging decisions must follow the approved architecture.

---

# 12. Development and Implementation Strategy

Development must proceed through controlled phases.

The implementation must be based on actual repository evidence, not assumptions.

## D0 — Baseline Stabilization

Objective:

Establish a reliable engineering foundation.

Includes:

- Windows process compatibility.
- Test reliability.
- Lint recovery.
- Formatting recovery.
- CI workflow correction.
- Documentation accuracy.
- Security preservation.

## D0.5 — Full Diff and Security Audit

Objective:

Independently review all D0 changes.

Includes:

- Complete Git diff review.
- Windows process security.
- Secret storage assessment.
- CI security.
- Architecture compatibility.
- D1 readiness assessment.

## D1 — Contracts & Database Foundation

Objective:

Prepare the data architecture required for secure project-isolated communication.

Potential entities:

- ConnectionProfile.
- AgentBinding.
- PromptEnvelope.
- PromptDelivery.
- BindingHistory.
- ExecutionRoutingContext.

Includes:

- Shared contracts.
- Database migration.
- Foreign keys.
- Indexes.
- Uniqueness constraints.
- Data validation.
- Backwards compatibility.
- Project isolation.

## D2 — Server-Side Routing Enforcement

Objective:

Ensure every execution is delivered only to its authorized agent.

Includes:

- Binding validation.
- Project/connection/agent matching.
- Fail-closed dispatch.
- Routing policy enforcement.
- Execution provenance.
- Binding lifecycle.
- Cross-project isolation.
- Concurrency handling.
- Security regression tests.

D2 must be completed and verified before the routing UI is treated as production-ready.

## Later Phases

Subsequent development will cover:

- MCP connection and integration improvements.
- Prompt delivery and response retrieval.
- Execution monitoring.
- Dashboard implementation.
- Recovery and notification improvements.
- Security hardening.
- End-to-end integration.
- Windows desktop packaging.
- Production verification and release.

The exact phase order must be maintained in the approved implementation roadmap.

---

# 13. What This Project Is NOT

Understanding the boundaries is essential.

AUTONOMOUS-PROJECT-RELAY is:

- Not a new general-purpose AI model.
- Not a replacement for ChatGPT.
- Not a replacement for Claude Code, Codex, or Gemini CLI.
- Not a standalone autonomous planning brain.
- Not a tool that independently decides what a developer should build.
- Not a mobile application.
- Not merely a prompt storage application.
- Not merely a terminal wrapper.
- Not a dashboard without execution infrastructure.

It is a structured communication, execution, monitoring, and evidence bridge between ChatGPT and external coding agents.

---

# 14. Human Control and Authorization

Automation must never mean unlimited permission.

The developer retains control over:

- Project authorization.
- Agent assignment.
- Working-directory permissions.
- Execution approval.
- Sensitive operations.
- Retry limits.
- Execution cancellation.
- Scope changes.

The system must not silently expand a task into unrelated development work.

If the developer authorizes a specific task, Relay must support that scope without treating it as permission to modify the entire project.

If the developer authorizes a complete project goal, the workflow can continue until that authorized scope has been verified.

---

# 15. Expected Final User Experience

Imagine the following scenario.

A developer opens AUTONOMOUS-PROJECT-RELAY on Windows.

The developer configures:

- Project A.
- A ChatGPT connection.
- Claude Code as the assigned agent.

The developer also configures another project with a different connection and agent.

The developer then communicates with ChatGPT:

"Complete the authentication module in Project A."

ChatGPT analyzes the project and creates an implementation prompt.

ChatGPT sends the prompt through the Relay MCP connector.

Relay verifies the project binding and sends the prompt to the correct Claude Code execution environment.

Claude Code implements the requested functionality.

Relay collects:

- Changed files.
- Git diff.
- Test results.
- Execution logs.
- Completion report.

ChatGPT retrieves those results and reviews them.

If the implementation is correct, ChatGPT prepares the next task.

If the implementation is incomplete, ChatGPT prepares a correction prompt.

Relay transports the correction to the authorized agent.

The developer can observe the execution from the dashboard.

When the authorized work is completed, the system sends the configured completion notification.

The developer does not need to manually transfer every prompt and report between tools.

This is the experience AUTONOMOUS-PROJECT-RELAY is designed to deliver.

---

# 16. Final Project Philosophy

The most important design principle is separation of responsibilities.

**ChatGPT thinks.**

**AUTONOMOUS-PROJECT-RELAY connects, transports, manages, and records.**

**Coding agents execute.**

**The developer authorizes and controls.**

Each component has a clear responsibility.

This separation reduces architectural duplication, improves security, and makes the overall system easier to maintain and extend.

The ultimate goal is to build a dependable development bridge that allows a developer to coordinate complex software projects through ChatGPT while using specialized external coding agents to perform implementation work.

AUTONOMOUS-PROJECT-RELAY should make AI-assisted software development more connected, traceable, controlled, reliable, and scalable.

---

**Project:** AUTONOMOUS-PROJECT-RELAY

**Core Identity:** AI Development Communication & Execution Bridge

**Primary Intelligence:** ChatGPT

**Communication Protocol:** Model Context Protocol (MCP)

**Execution Workers:** External AI Coding Agents

**Control Interface:** Windows Desktop Application with Integrated Web Dashboard

**Fundamental Principle:** One Brain. One Bridge. Multiple Workers. Complete Execution Evidence.