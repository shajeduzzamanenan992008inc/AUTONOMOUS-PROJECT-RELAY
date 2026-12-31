# AUTONOMOUS-PROJECT-RELAY
## Master Project Plan & Engineering Specification

**Product Name:** AUTONOMOUS-PROJECT-RELAY  
**Product Type:** Windows Desktop-Based Autonomous AI Project Engineering System  
**Architecture:** Local-First, AI-Orchestrated, Multi-Agent, MCP-Connected  
**Document Type:** Master Product Plan & Technical Development Specification  
**Status:** Planned — Implementation and verification are ongoing  
**Primary Platform:** Windows Desktop  
**Additional Interface:** Integrated Web Dashboard  
**Primary Objective:** Fully automated, controlled, evidence-based software project engineering.

---

# 1. Executive Summary

AUTONOMOUS-PROJECT-RELAY is a Windows-based autonomous AI project engineering platform designed to manage and execute software engineering projects through coordinated AI agents.

Its primary purpose is to eliminate repetitive manual communication between ChatGPT and external coding agents.

Currently, a typical development workflow requires a user to:

1. Explain a project requirement to ChatGPT.
2. Receive an engineering plan and development prompt.
3. Copy the prompt into a coding agent such as Claude Code.
4. Wait for the coding agent to complete its work.
5. Copy the execution report back into ChatGPT.
6. Receive a review and the next development prompt.
7. Repeat the process until the requested project or task is complete.

AUTONOMOUS-PROJECT-RELAY aims to automate this entire communication and engineering workflow through a secure local runtime, MCP connectivity, agent adapters, persistent task orchestration, and evidence-based completion verification.

The user should be able to provide one initial instruction, select or automatically trigger the appropriate execution mode, and allow the system to coordinate the development process.

ChatGPT acts as the primary planning and review intelligence when connected through a supported integration. Local coding agents perform authorized development operations on the user's computer.

The platform continuously coordinates:

- Project analysis.
- Requirement understanding.
- Engineering planning.
- Prompt generation.
- Coding-agent execution.
- Report collection.
- Independent review.
- Test verification.
- Correction and retry.
- Next-task generation.
- Project-wide progress tracking.
- Verified task or project completion.
- Notifications and recovery.

The ultimate objective is to create a reliable autonomous engineering environment that can take a software project from its current state to its defined completion criteria with minimal repetitive user intervention.

---

# 2. Product Vision

## 2.1 Vision Statement

Build a unified AI engineering system where users provide project goals and AUTONOMOUS-PROJECT-RELAY manages the complete authorized software engineering lifecycle.

The system must not operate as merely a prompt generator, terminal wrapper, coding-agent launcher, or project dashboard.

It must function as an integrated project engineering control system.

## 2.2 Core Principle

**One Initial Instruction → Continuous AI Planning → Automatic Agent Execution → Evidence Collection → Independent Review → Automatic Next Prompt → Verified Completion.**

## 2.3 Product Goals

1. Eliminate repetitive manual prompt and report copy-pasting.
2. Connect ChatGPT with local coding agents through a supported and secure communication architecture.
3. Coordinate multiple AI coding agents.
4. Maintain complete project context and development history.
5. Automatically identify remaining engineering work.
6. Verify implementation through real tests and evidence.
7. Correct failed work before progressing to unrelated tasks.
8. Recover safely from crashes and interruptions.
9. Protect the user's projects, files, credentials, and development environment.
10. Provide transparent project progress and completion reporting.

---

# 3. Core System Architecture

The platform must be divided into independently maintainable components connected through well-defined contracts.

## 3.1 Primary Architecture Components

### A. ChatGPT — Primary Planning and Review Intelligence

ChatGPT is the primary external planning and review intelligence.

Responsibilities:

- Understand user instructions.
- Analyze project requirements.
- Generate engineering plans.
- Generate detailed coding-agent prompts.
- Review agent reports.
- Evaluate implementation evidence.
- Identify missing requirements.
- Detect incomplete or incorrect implementations.
- Generate correction prompts.
- Determine whether a task satisfies its acceptance criteria.
- Recommend the next highest-priority engineering task.
- Evaluate project-wide completion.
- Produce final engineering reports.

ChatGPT must not treat an agent's statement of success as proof of successful implementation.

It must evaluate available evidence, including test results, code changes, logs, and acceptance criteria.

### B. AUTONOMOUS-PROJECT-RELAY Local Runtime

The local runtime is the main execution and orchestration environment on the user's Windows computer.

Responsibilities:

- Manage connected projects.
- Maintain project execution state.
- Manage task queues.
- Dispatch authorized prompts to coding agents.
- Receive agent responses.
- Collect execution reports.
- Capture Git diffs and file changes.
- Execute approved validation commands.
- Manage agent processes.
- Handle timeouts and cancellation.
- Maintain execution history.
- Manage checkpoints and recovery.
- Enforce security policies.
- Communicate with connected MCP clients.

The local runtime must remain operational independently of the desktop user interface.

### C. MCP Communication Layer

The MCP layer provides standardized tool connectivity between compatible AI clients and the local runtime.

It must expose controlled capabilities for:

- Project discovery.
- Project inspection.
- Task creation.
- Prompt dispatch.
- Agent execution.
- Execution status.
- Report retrieval.
- Diff retrieval.
- Test-result retrieval.
- Review submission.
- Approval management.
- Recovery operations.
- Project completion status.

MCP must enforce authentication, authorization, input validation, and tool-specific permissions.

MCP does not automatically inject new messages into an existing ChatGPT conversation. ChatGPT must invoke available tools through a supported active session and interaction flow.

### D. Coding Agent Execution Layer

The system must support multiple coding agents through a consistent adapter architecture.

Initial integrations:

- Claude Code.
- OpenAI Codex CLI.
- Gemini CLI.

Future integrations:

- Other compatible local coding agents.
- Custom command-line agents.
- Additional MCP-connected engineering agents.

Each agent must be independently discoverable, configurable, executable, monitorable, and replaceable.

### E. Web Dashboard

The Web Dashboard provides a centralized interface for monitoring and controlling the platform.

It must communicate with the local runtime through authenticated APIs or an equivalent secure communication channel.

### F. Windows Desktop Application

The desktop application provides the primary user-facing control center.

It must manage:

- Project selection.
- Execution modes.
- Runtime status.
- Agent connections.
- Task monitoring.
- Approval requests.
- Notifications.
- Application settings.
- Logs and reports.

The desktop application must not contain critical orchestration logic that should belong to the local runtime.

---

# 4. Complete Autonomous Development Workflow

The complete development workflow must support the following lifecycle.

## Stage 1 — Initial User Instruction

The user provides a project-level or task-level instruction.

Examples:

- Complete the entire software project.
- Fix all identified bugs.
- Implement an authentication module.
- Integrate the existing services.
- Audit and repair security vulnerabilities.

The system analyzes the instruction and determines its scope.

## Stage 2 — Execution Mode Detection

The system automatically identifies the appropriate execution mode.

### Continuous Project Mode

Triggered by instructions that request full project development or completion.

The system creates and executes a complete project roadmap.

### Task Completion Mode

Triggered by instructions that request one specific task or module.

The system completes only the requested scope and its necessary dependencies.

## Stage 3 — Project Analysis

The system analyzes the project repository.

Analysis includes:

- Directory structure.
- Source files.
- Existing functionality.
- Architecture.
- Dependencies.
- Build configuration.
- Test infrastructure.
- Security implementation.
- Documentation.
- Integration points.
- Known defects.
- Missing features.
- Existing technical debt.

The analysis must distinguish between verified implementation and documentation-only claims.

## Stage 4 — Engineering Planning

The planning engine converts the requirements into an actionable engineering plan.

The plan must include:

- Objectives.
- Tasks.
- Subtasks.
- Dependencies.
- Priority.
- Estimated complexity.
- Acceptance criteria.
- Required agents.
- Validation requirements.
- Risks.
- Approval requirements.

## Stage 5 — Prompt Generation

ChatGPT generates detailed, context-aware engineering prompts for coding agents.

Each prompt must contain:

- Project identity.
- Relevant project context.
- Task objective.
- Exact scope.
- Relevant files or modules.
- Implementation requirements.
- Constraints.
- Security requirements.
- Testing requirements.
- Acceptance criteria.
- Reporting requirements.

Prompts must be versioned and associated with their corresponding tasks.

## Stage 6 — Automatic Agent Dispatch

The local runtime sends the approved prompt to the appropriate coding agent.

The adapter must:

1. Check agent availability.
2. Verify the configured executable.
3. Validate the project working directory.
4. Apply execution permissions.
5. Launch the agent process.
6. Stream execution output.
7. Monitor progress.
8. Detect failures and timeouts.
9. Capture the final result.

## Stage 7 — Execution Evidence Collection

After execution, the runtime collects:

- Agent execution report.
- Modified file list.
- Git diff.
- Git status.
- Build output.
- Test output.
- Error logs.
- Exit codes.
- Execution duration.
- Agent identity.
- Prompt version.
- Task identifier.

The report must be linked to the exact execution and task.

## Stage 8 — Independent Review

ChatGPT reviews the collected evidence.

The review must evaluate:

- Whether the requested work was implemented.
- Whether the implementation matches the requirements.
- Whether existing functionality was preserved.
- Whether the code is integrated correctly.
- Whether tests actually ran.
- Whether test results are valid.
- Whether security requirements were respected.
- Whether acceptance criteria were satisfied.

Possible review outcomes:

- PASS.
- FAIL.
- PARTIALLY_PASS.
- BLOCKED.
- NEEDS_APPROVAL.

## Stage 9 — Correction Loop

If the review fails, the system must generate a correction prompt.

The coding agent must address the identified problems before unrelated work begins.

The system must maintain bounded retries.

Repeated failures must trigger escalation or a controlled pause.

## Stage 10 — Next Task Generation

After a successful review, the Project Completion Intelligence Engine evaluates the entire remaining project backlog.

It determines the next task based on:

- Project requirements.
- Dependencies.
- Priority.
- Existing implementation.
- Remaining defects.
- Integration readiness.
- Security requirements.
- Acceptance criteria.

The next task must not be selected simply because it appears next in a static list.

## Stage 11 — Verified Completion

A task or project can be marked complete only when its applicable acceptance criteria are satisfied with sufficient evidence.

The system then generates the appropriate completion report and notifications.

---

# 5. Execution Modes

Two independent execution modes are mandatory.

## 5.1 Continuous Project Mode

**Purpose:** Complete the user's entire requested project scope.

Example instruction:

"Complete the entire AUTONOMOUS-PROJECT-RELAY project."

Workflow:

1. Analyze the complete project.
2. Identify all required features and engineering gaps.
3. Build the project roadmap.
4. Generate the first engineering prompt.
5. Dispatch the prompt to an appropriate coding agent.
6. Collect execution evidence.
7. Review the result.
8. Generate corrections if necessary.
9. Recalculate project progress.
10. Select the next dependency-ready task.
11. Continue until all mandatory completion criteria are satisfied.

The system must continue through the project backlog without requiring the user to manually submit every next prompt, subject to the active integration's capabilities and configured autonomy permissions.

It must stop when:

- All requested requirements are verified.
- A critical failure requires human intervention.
- An approval is required.
- An execution limit is reached.
- A security policy blocks further execution.
- The user pauses or cancels the project.

## 5.2 Task Completion Mode

**Purpose:** Complete one explicitly requested task or module.

Example instructions:

- "Build the login system."
- "Fix this specific bug."
- "Complete the MCP server."
- "Implement the notification module."

Workflow:

1. Understand the requested task.
2. Identify necessary dependencies.
3. Generate a scoped implementation plan.
4. Dispatch the task to an agent.
5. Collect evidence.
6. Review the result.
7. Correct failures.
8. Verify completion.
9. Stop.

The system must not automatically begin unrelated features.

Required dependencies may be implemented only when they are genuinely necessary to complete the requested task and remain within the permitted scope.

## 5.3 Automatic Mode Detection Rules

| User Instruction | Selected Mode |
|---|---|
| Complete the entire project | Continuous Project Mode |
| Build all remaining features | Continuous Project Mode |
| Finish the complete application | Continuous Project Mode |
| Fix one specific bug | Task Completion Mode |
| Build the login module | Task Completion Mode |
| Complete one API | Task Completion Mode |
| Finish the remaining project work | Continuous Project Mode |
| Audit the repository only | Task Completion Mode |

If the instruction is ambiguous and the distinction materially affects scope or risk, the system must request clarification.

## 5.4 Scope Enforcement

The user's requested scope is authoritative.

The system must:

- Never silently expand task scope.
- Never start unrelated features in Task Completion Mode.
- Avoid modifying unrelated files.
- Record necessary scope adjustments.
- Request approval for material scope changes.
- Stop when the requested task is complete.

---

# 6. Project Completion Intelligence Engine

This is one of the most important components of AUTONOMOUS-PROJECT-RELAY.

It must understand the entire project, not merely the currently executing task.

## 6.1 Responsibilities

The engine must:

- Maintain a complete requirement registry.
- Track features and modules.
- Identify missing functionality.
- Detect unresolved bugs.
- Build dependency relationships.
- Detect integration gaps.
- Identify unverified implementation claims.
- Prioritize remaining engineering work.
- Recalculate project progress.
- Recommend the next best task.
- Determine whether project completion criteria have been met.

## 6.2 Project Requirement Registry

Each requirement must have a persistent record.

Suggested fields:

- Requirement ID.
- Requirement title.
- Description.
- Category.
- Priority.
- Scope.
- Dependencies.
- Acceptance criteria.
- Implementation status.
- Verification status.
- Evidence references.
- Last review.
- Associated tasks.

## 6.3 Task Dependency Graph

The engine must maintain a directed dependency graph.

A task must not begin until its required dependencies are satisfied.

Example:

```text
Project Requirements
        |
        v
Shared Contracts
        |
        v
Local Runtime
        |
        v
Agent Adapters
        |
        v
MCP Integration
        |
        v
ChatGPT Integration
        |
        v
Continuous Orchestration
        |
        v
Desktop Application
        |
        v
Web Dashboard
        |
        v
Notifications
        |
        v
End-to-End Verification
        |
        v
Release
```

The actual task order must be calculated from the project's architecture and dependency graph.

## 6.4 Evidence-Based Progress Calculation

Project progress must not be based only on the number of completed tasks or files.

Each requirement must be evaluated against its acceptance criteria.

Suggested requirement states:

- NOT_STARTED.
- PLANNED.
- IN_PROGRESS.
- IMPLEMENTED.
- VERIFICATION_PENDING.
- VERIFIED.
- BLOCKED.
- FAILED.
- DEFERRED.

Only verified requirements count as fully completed.

The progress engine should use weighted requirements:

`Project Progress = Verified Requirement Weight / Total Required Weight × 100`

Weights must be defined transparently and must not be changed merely to increase the reported percentage.

The dashboard must distinguish:

- Implemented progress.
- Verified progress.
- Blocked work.
- Remaining work.
- Overall verified completion.

Example:

| Component | Status |
|---|---|
| Authentication | Verified |
| Database Integration | Verified |
| Dashboard | In Progress |
| Security Testing | Pending |
| Final Integration | Pending |

The system must explain how its percentage was calculated.

---

# 7. Agent Orchestration System

## 7.1 Supported Agents

Initial provider support:

- Claude Code.
- Codex CLI.
- Gemini CLI.

The architecture must support additional providers without requiring changes to the core orchestration engine.

## 7.2 Unified Agent Adapter Interface

Every adapter must implement consistent operations:

- Discover agent.
- Check availability.
- Read version.
- Validate configuration.
- Submit task.
- Stream output.
- Check status.
- Cancel execution.
- Terminate process.
- Collect result.
- Normalize errors.

## 7.3 Multi-Agent Coordination

The platform should support:

- Sequential execution.
- Parallel execution.
- Specialized agent assignment.
- Independent review agents.
- Integration agents.
- Testing agents.
- Security review agents.

Parallel tasks must use isolated workspaces or Git worktrees when necessary.

Shared project files must not be modified concurrently without coordination.

## 7.4 Agent Selection Intelligence

The system should select agents based on:

- Task complexity.
- Agent capabilities.
- Language and framework support.
- Tool availability.
- Execution history.
- Reliability.
- Cost and usage limits, where known.
- User configuration.

The system must not assume every provider is installed or available.

---

# 8. MCP Connector and ChatGPT Integration

## 8.1 Objective

Establish secure communication between ChatGPT and the local AUTONOMOUS-PROJECT-RELAY runtime.

## 8.2 Required Capabilities

The MCP connector should expose tools for:

1. Project discovery.
2. Project inspection.
3. Project requirement retrieval.
4. Task planning support.
5. Prompt submission.
6. Agent execution.
7. Execution monitoring.
8. Report retrieval.
9. Git diff retrieval.
10. Test evidence retrieval.
11. Review submission.
12. Task status updates.
13. Approval requests.
14. Recovery and resume.
15. Project completion reporting.

The final registry must use canonical tool names and documented input/output schemas.

## 8.3 Communication Lifecycle

```text
ChatGPT
   |
   | Planning and Prompt
   v
MCP Connector
   |
   v
Local Runtime
   |
   v
Coding Agent
   |
   | Execution Report and Evidence
   v
Local Runtime
   |
   v
MCP Connector
   |
   v
ChatGPT Review
   |
   v
Next Prompt or Correction Prompt
```

## 8.4 Important Platform Constraint

MCP provides tool connectivity; it does not independently create new messages inside an existing ChatGPT conversation.

The architecture must distinguish between:

- Tool calls made during an active ChatGPT interaction.
- Local autonomous orchestration.
- Scheduled or background workflows.
- External AI-provider API execution.

When ChatGPT is unavailable or inactive, the local system must not falsely claim that ChatGPT has reviewed new results.

Unattended continuation may use an explicitly configured local or external AI orchestration provider. Such operation must be clearly identified and must not be represented as a ChatGPT review.

When ChatGPT becomes available through a supported interaction, pending evidence can be submitted for review.

---

# 9. Continuous Development and Recovery Engine

## 9.1 Continuous Loop

The system must maintain a persistent development loop:

```text
INITIAL GOAL
     |
     v
PROJECT ANALYSIS
     |
     v
ENGINEERING PLAN
     |
     v
PROMPT GENERATION
     |
     v
AGENT EXECUTION
     |
     v
EVIDENCE COLLECTION
     |
     v
INDEPENDENT REVIEW
     |
     +------ FAIL ------+
     |                  |
     v                  |
CORRECTION PROMPT       |
     |                  |
     v                  |
AGENT RE-EXECUTION -----+
     |
    PASS
     |
     v
PROJECT COMPLETION INTELLIGENCE
     |
     v
NEXT TASK SELECTION
     |
     v
NEXT PROMPT
     |
     v
REPEAT UNTIL COMPLETION
```

## 9.2 Persistent State

The runtime must persist:

- Current project.
- Execution mode.
- Current phase.
- Active task.
- Task dependencies.
- Prompt versions.
- Agent identity.
- Execution identifiers.
- Process state.
- Reports.
- Review decisions.
- Test evidence.
- Retry counts.
- Checkpoints.
- Pending approvals.
- Notification delivery state.

## 9.3 Failure Recovery

The platform must recover from:

- Agent crashes.
- Runtime crashes.
- Application restarts.
- Internet disconnection.
- API limits.
- Provider unavailability.
- Process timeouts.
- Interrupted builds.
- Partial task execution.

Recovery must use persistent checkpoints and validated execution state.

It must never assume that an interrupted task completed successfully.

## 9.4 Retry and Escalation

Retry limits must be configurable.

After repeated failure:

- Stop automatic retries.
- Preserve diagnostic information.
- Identify the failure category.
- Notify the user.
- Request intervention where necessary.

Infinite retry loops are prohibited.

## 9.5 Pause and Resume

The user must be able to:

- Pause execution.
- Resume execution.
- Cancel a task.
- Stop the entire project.
- Inspect pending work.
- Approve blocked operations.

Resuming must continue from the last verified safe checkpoint.

---

# 10. Security and Authorization

Security must be integrated into every execution layer.

## 10.1 Project Isolation

- Validate project paths.
- Prevent path traversal.
- Prevent unauthorized filesystem access.
- Detect symlink and junction escapes.
- Revalidate working directories before process execution.
- Isolate agent workspaces when necessary.

## 10.2 Process Security

- Use controlled process spawning.
- Validate executable paths.
- Avoid unsafe shell interpolation.
- Apply timeouts.
- Support process-tree termination.
- Track child processes.
- Prevent unauthorized background processes.

## 10.3 Credential Security

Credentials must never be hardcoded.

Use:

- Windows secure credential storage where supported.
- Protected environment configuration.
- Secure secret-store abstractions.
- `.env.example` for documentation.
- `.env` for local development secrets, excluded from Git.

Telegram Bot Tokens, API keys, and other credentials must never appear in logs or reports.

Where possible, production credentials should be stored using Windows-protected credential storage rather than ordinary plaintext files.

## 10.4 Authorization Levels

The platform should support:

- Read-only operations.
- Safe project analysis.
- Authorized file modifications.
- Agent execution.
- Destructive operations.
- Git operations.
- Remote operations.
- Administrative settings.

Sensitive operations must require explicit approval according to the configured policy.

## 10.5 Git Safety

The system must never silently:

- Delete user work.
- Reset a repository.
- Clean untracked files.
- Overwrite unrelated modifications.
- Commit changes.
- Push changes.
- Create pull requests.
- Merge branches.

Git operations must follow explicit permissions and approval rules.

---

# 11. Desktop Application

## 11.1 Primary Interface

The Windows Desktop Application is the main user control center.

It must provide:

- Dashboard.
- Project Manager.
- Execution Control.
- Agent Manager.
- Task Manager.
- Project Intelligence.
- Reports.
- Logs.
- Approval Center.
- Recovery Center.
- Notification Settings.
- General Settings.

## 11.2 Main Dashboard

The dashboard must display:

- Connected projects.
- Active project.
- Current execution mode.
- Current phase.
- Current task.
- Active coding agents.
- Agent health.
- Task status.
- Verified completion percentage.
- Remaining requirements.
- Blocked tasks.
- Recent reports.
- Recent errors.
- Runtime health.

## 11.3 Execution Control

The user must be able to:

- Start project execution.
- Start a specific task.
- Pause execution.
- Resume execution.
- Cancel execution.
- Stop all agents.
- Inspect the current prompt.
- Review agent output.
- Approve restricted operations.

## 11.4 Agent Management

Provide:

- Agent discovery.
- Agent installation guidance.
- Agent configuration.
- Provider selection.
- Version display.
- Connection status.
- Execution history.
- Capability information.
- Health monitoring.

---

# 12. Web Dashboard

The Web Dashboard must provide a unified view of the local runtime.

Required capabilities:

- Project overview.
- Execution monitoring.
- Agent status.
- Task tracking.
- Progress visualization.
- Prompt history.
- Report viewer.
- Diff viewer.
- Test results.
- Logs.
- Approval requests.
- Notification settings.
- Runtime diagnostics.

The dashboard must use authenticated communication and must not expose the local runtime publicly by default.

Remote access must require an explicitly configured secure connection.

The dashboard must not become an independent source of truth. Persistent runtime state remains authoritative.

---

# 13. Notification System

The notification system is a mandatory platform component.

It must independently support:

1. Windows Desktop Notifications.
2. Desktop Notification Sound.
3. Telegram Notifications.

Each channel must have independent settings.

## 13.1 Desktop Notifications

The system must display notifications for:

- Task completion.
- Project completion.
- Task failure.
- Agent crash.
- Runtime failure.
- Approval required.
- Long-running or stalled execution.
- Recovery events.

## 13.2 Desktop Sound Control

The Settings interface must provide:

- Desktop Sound: ON/OFF.
- Sound Volume: configurable.
- Sound event preferences.
- Optional sound selection.

Sound must work independently of desktop notification visibility.

When sound is OFF, other enabled notification channels must continue working.

## 13.3 Telegram Integration

The system must support Telegram Bot notifications.

Telegram settings:

- Enable/Disable Telegram Notifications.
- Bot configuration.
- Chat ID configuration.
- Connection validation.
- Test notification.
- Notification event selection.

Secrets must be stored securely and must never be committed to the repository.

## 13.4 Completion Notification

Example:

```text
PROJECT RELAY BOT

SUCCESS — TASK COMPLETED

Project: AUTONOMOUS-PROJECT-RELAY
Task: Requested Feature Development
Status: COMPLETED
AI Review: PASSED
Testing: PASSED
Remaining Requested Tasks: 0

The requested task has been successfully
implemented and verified.

Final Report: [Report Link]
```

## 13.5 Failure Notification

Failure notifications must clearly distinguish:

- Implementation failure.
- Test failure.
- Agent crash.
- Timeout.
- Network failure.
- Approval required.
- Verification blocked.

A failed task must never generate a success notification.

## 13.6 Duplicate Prevention

The system must maintain notification event identifiers and delivery records.

It must prevent duplicate notifications for the same completion event.

Notification retries must be idempotent.

## 13.7 Independent Notification Controls

Example:

| Setting | Independent Control |
|---|---|
| Desktop Notifications | ON/OFF |
| Desktop Sound | ON/OFF |
| Sound Volume | Adjustable |
| Telegram Notifications | ON/OFF |

Disabling sound must not disable desktop notifications or Telegram messages.

Disabling Telegram must not affect desktop notifications.

---

# 14. Reporting and Evidence Management

Every task must have a structured execution record.

## 14.1 Required Report Information

- Project name.
- Project identifier.
- Task identifier.
- Task title.
- Execution mode.
- Agent name.
- Prompt version.
- Start time.
- Completion time.
- Execution status.
- Files created.
- Files modified.
- Files deleted.
- Git diff.
- Build results.
- Test results.
- Security findings.
- Errors.
- Review decision.
- Remaining issues.

## 14.2 Evidence Requirements

The system must distinguish:

- Agent-reported success.
- Code implementation evidence.
- Test execution evidence.
- Runtime verification.
- Independent review.
- Final acceptance.

These are different verification levels.

An agent's textual report alone must never establish final completion.

## 14.3 Report Storage

Reports must be persistently stored and linked to the associated task and execution.

The system should support:

- Report search.
- Historical comparison.
- Export.
- Diff viewing.
- Test-result inspection.
- Final project report generation.

---

# 15. Data Management and Persistence

The platform must use a reliable persistent data layer.

Core data entities should include:

- Projects.
- Project Requirements.
- Project Phases.
- Tasks.
- Subtasks.
- Task Dependencies.
- Agents.
- Agent Configurations.
- Executions.
- Prompts.
- Reports.
- Review Decisions.
- Evidence Records.
- Checkpoints.
- Approvals.
- Notifications.
- Audit Events.
- Application Settings.

The data layer must support:

- Atomic updates.
- Data integrity.
- Schema migrations.
- Backup.
- Recovery.
- Concurrent access control.
- Execution-state persistence.

The database design must support long-running projects without losing history.

---

# 16. Reliability and Observability

The system must provide complete operational visibility.

## 16.1 Runtime Monitoring

Monitor:

- Runtime health.
- Agent process health.
- MCP connectivity.
- Queue status.
- Task execution.
- Memory usage.
- CPU usage.
- Process failures.
- Provider availability.

## 16.2 Logging

Logs must be structured and associated with:

- Project.
- Task.
- Execution.
- Agent.
- Component.
- Timestamp.
- Severity.

Sensitive information must be redacted.

## 16.3 Diagnostics

Provide diagnostic reports for:

- Agent connection failures.
- Dependency problems.
- Build failures.
- Runtime crashes.
- MCP communication failures.
- Database errors.
- Notification delivery problems.
- Recovery failures.

---

# 17. Technology and Implementation Strategy

The implementation technology must be selected based on actual repository architecture and compatibility.

Potential technology areas include:

- Windows Desktop Framework.
- Web Dashboard Framework.
- TypeScript and Node.js runtime.
- MCP SDK.
- SQLite or an appropriate persistent database.
- Windows process and credential integrations.
- Secure local API communication.
- Agent-specific adapters.
- Automated testing infrastructure.

Existing repository decisions must be reviewed before introducing replacement technologies.

The system must maintain clear separation between:

- User interface.
- Runtime orchestration.
- Agent adapters.
- MCP communication.
- Data persistence.
- Security services.
- Notification services.
- Project intelligence.

Avoid unnecessary rewrites and duplicated implementations.

---

# 18. Development Roadmap

Development must proceed through dependency-aware phases.

The following roadmap describes the intended product lifecycle. It is not a claim that these phases are already implemented.

## Phase 0 — Requirements and Architecture

- Define product requirements.
- Establish system boundaries.
- Define shared contracts.
- Define task lifecycle.
- Define security model.
- Define execution modes.
- Define completion criteria.

## Phase 1 — Core Contracts and Data Foundation

- Shared schemas.
- Project models.
- Task models.
- Execution models.
- Agent contracts.
- Report contracts.
- Persistent data foundation.

## Phase 2 — Local Runtime

- Runtime lifecycle.
- Project management.
- Task orchestration.
- Process management.
- Storage services.
- Security controls.
- Recovery foundation.

## Phase 3 — Coding Agent Adapters

- Claude Code.
- Codex CLI.
- Gemini CLI.
- Unified adapter interface.
- Execution monitoring.
- Report collection.

## Phase 4 — MCP Integration

- Canonical MCP tools.
- Tool schemas.
- Authentication.
- Authorization.
- Runtime communication.
- Integration testing.

## Phase 5 — ChatGPT Integration

- Supported MCP connection.
- Prompt dispatch.
- Report retrieval.
- Evidence submission.
- Review workflow.
- Next-prompt coordination.
- Integration limitation handling.

## Phase 6 — Autonomous Orchestration

- Continuous Project Mode.
- Task Completion Mode.
- Automatic mode detection.
- Persistent execution loop.
- Correction workflow.
- Retry and escalation.
- Pause and resume.

## Phase 7 — Project Completion Intelligence Engine

- Requirement registry.
- Project-wide analysis.
- Dependency graph.
- Priority engine.
- Remaining-work detection.
- Evidence-based progress.
- Completion verification.

## Phase 8 — Windows Desktop Application

- Application shell.
- Dashboard.
- Project Manager.
- Agent Manager.
- Execution Control.
- Approval Center.
- Reports and logs.
- Settings.

## Phase 9 — Web Dashboard

- Authenticated dashboard.
- Project overview.
- Execution monitoring.
- Task tracking.
- Report viewer.
- Diff viewer.
- Agent management.
- Remote-access security.

## Phase 10 — Notification System

- Windows notifications.
- Desktop sound.
- Sound volume.
- Telegram integration.
- Independent channel controls.
- Duplicate prevention.
- Failure and recovery alerts.

## Phase 11 — Advanced Reliability and Security

- Crash recovery.
- Checkpoint management.
- Process isolation.
- Secure credential storage.
- Audit logging.
- Failure escalation.
- Adversarial security testing.

## Phase 12 — End-to-End Integration

Validate the entire system:

User Instruction → ChatGPT Planning → MCP Dispatch → Local Runtime → Coding Agent → Execution Evidence → ChatGPT Review → Next Prompt → Verified Completion.

Test both execution modes.

## Phase 13 — Packaging and Release

- Windows installer.
- Runtime packaging.
- Configuration management.
- Upgrade strategy.
- Data migration.
- Uninstallation.
- Release verification.
- Documentation.
- Final acceptance.

---

# 19. Testing and Quality Assurance

Every component must have appropriate tests.

## 19.1 Unit Testing

Test individual components and contracts.

## 19.2 Integration Testing

Test communication between:

- Runtime and storage.
- Runtime and agent adapters.
- Runtime and MCP.
- Runtime and notification providers.
- Desktop application and runtime.
- Web Dashboard and runtime.

## 19.3 End-to-End Testing

Verify complete user workflows.

### Continuous Project Mode Test

1. Submit a complete project goal.
2. Confirm automatic mode detection.
3. Verify project analysis.
4. Verify task planning.
5. Verify prompt generation.
6. Verify agent dispatch.
7. Verify report collection.
8. Verify review.
9. Verify correction handling.
10. Verify next-task selection.
11. Verify completion detection.
12. Verify final notifications.

### Task Completion Mode Test

1. Submit one specific task.
2. Confirm task mode detection.
3. Verify dependency handling.
4. Verify implementation.
5. Verify review and correction.
6. Confirm the task stops after successful completion.
7. Confirm unrelated tasks remain untouched.

## 19.4 Failure Testing

Test:

- Agent crash.
- Network interruption.
- API rate limit.
- Runtime restart.
- Duplicate report delivery.
- Invalid prompt.
- Invalid project path.
- Unauthorized operation.
- Failed build.
- Failed test.
- Notification delivery failure.

## 19.5 Quality Gates

No phase should be accepted without:

- Successful applicable builds.
- Passing required tests.
- Verified integration.
- Updated documentation.
- Security review.
- Actual evidence.

---

# 20. Completion and Acceptance Criteria

The entire product is complete only when the mandatory product requirements are implemented and independently verified.

## 20.1 Core Acceptance Criteria

- [ ] Windows Desktop Application works.
- [ ] Local runtime operates reliably.
- [ ] Project discovery and management work.
- [ ] ChatGPT connects through a supported integration.
- [ ] MCP communication works.
- [ ] Claude Code integration is verified.
- [ ] Codex integration is verified.
- [ ] Gemini CLI integration is verified.
- [ ] Prompt dispatch works.
- [ ] Execution reports return automatically.
- [ ] Git diffs and test evidence are collected.
- [ ] Independent review workflow works.
- [ ] Correction loop works.
- [ ] Continuous Project Mode works.
- [ ] Task Completion Mode works.
- [ ] Automatic mode detection works.
- [ ] Project Completion Intelligence Engine works.
- [ ] Dependency-aware task selection works.
- [ ] Evidence-based progress calculation works.
- [ ] Pause, resume, and recovery work.
- [ ] Desktop notifications work.
- [ ] Desktop sound controls work.
- [ ] Telegram notifications work.
- [ ] Independent notification settings work.
- [ ] Duplicate notification prevention works.
- [ ] Security and authorization controls work.
- [ ] Dashboard accurately displays execution state.
- [ ] Reports and execution history persist.
- [ ] End-to-end acceptance tests pass.
- [ ] Windows packaging and installation work.

## 20.2 Completion Rules

The system must never declare a project complete solely because:

- An agent reports success.
- A prompt was executed.
- Files were created.
- A build command was started.
- Tests were skipped.
- A dashboard displays 100%.
- A task status was manually changed.

Completion must be supported by the project's defined acceptance criteria and verification evidence.

---

# 21. Operational Policies

## 21.1 User Control

The user retains final authority over project scope and sensitive operations.

## 21.2 Autonomy Boundaries

Autonomous operation must remain within configured permissions.

## 21.3 Failure Transparency

Failures must be reported honestly.

## 21.4 No Fabricated Progress

Implementation, verification, and completion must be represented separately.

## 21.5 Data Protection

Project files, credentials, execution history, and reports must be protected.

## 21.6 Backward Compatibility

Existing working project functionality must be preserved unless a documented and approved change requires otherwise.

## 21.7 Change Management

Backups, diffs, test evidence, and controlled modifications must be used throughout development.

## 21.8 No Unauthorized Remote Actions

Commit, push, pull request, merge, deployment, and destructive repository operations require the appropriate authorization.

---

# 22. Future Expansion

After the core product is stable, the architecture may support:

- Additional coding-agent providers.
- Specialized security agents.
- Dedicated testing agents.
- Architecture analysis agents.
- Documentation agents.
- Advanced multi-agent collaboration.
- Distributed execution workers.
- Additional notification providers.
- Advanced project analytics.
- More sophisticated recovery and migration.
- Organization-level project management.

Future features must not compromise the reliability or security of the core platform.

---

# 23. Final Product Definition

AUTONOMOUS-PROJECT-RELAY is intended to become a unified autonomous AI project engineering environment.

It connects user intent, ChatGPT planning, local execution, multiple coding agents, MCP communication, project intelligence, independent review, and evidence-based completion into one coordinated system.

The user should not need to repeatedly copy prompts between ChatGPT and coding agents or manually transfer execution reports.

Instead, the user provides the initial project goal and defines the permitted scope.

The system then manages the authorized engineering lifecycle:

**Understand → Analyze → Plan → Dispatch → Execute → Collect Evidence → Review → Correct → Verify → Continue → Complete.**

It must support both complete project development and isolated task completion.

It must preserve user control, protect local projects, recover from interruptions, and accurately report the real state of development.

The platform is not considered complete until the full required workflow operates reliably on Windows and all mandatory acceptance criteria have been verified.

---

# 24. Final Mission Statement

**AUTONOMOUS-PROJECT-RELAY — From One Instruction to Verified Project Completion.**

Build a secure, intelligent, continuously operating project engineering system that coordinates ChatGPT and local AI coding agents to analyze, develop, integrate, test, repair, and complete software projects with minimal repetitive human intervention.

**One Instruction. One Unified Engineering System. Continuous Verified Progress.**