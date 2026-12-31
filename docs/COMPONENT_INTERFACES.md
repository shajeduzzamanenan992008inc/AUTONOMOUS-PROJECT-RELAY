# AUTONOMOUS-PROJECT-RELAY — Component Interfaces

> Status: DRAFT (v0.1.0) · Scope: Prompt 01
> Defines the typed contracts between components. These are the **source of truth for shapes**;
> implementation lives in `packages/contracts`. All types are TypeScript `interface`s; payloads
> crossing any boundary are validated against JSON Schemas generated from them.

## 1. Identifier conventions

- `TaskId` = `task_<ulid>` (ULID for sortable, collision-resistant IDs)
- `ProjectId` = `project_<ulid>`
- `AgentId` = `agent_<slug>` (e.g. `agent_claude-code`)
- `WorkflowId` = `workflow_<ulid>`
- All timestamps are ISO-8601 UTC strings.

## 2. Core shared types (`contracts`)

### 2.1 Task

```ts
type TaskId = string;
type ProjectId = string;
type AgentId = string;
type WorkflowId = string;

type ExecutionMode = 'continuous_project' | 'task_completion';

type TaskStatus =
  | 'created'          // accepted, not yet queued
  | 'queued'           // waiting in queue
  | 'blocked_waiting_deps' // waiting on dependency terminal states
  | 'awaiting_approval'// requires high-risk approval
  | 'dispatched'       // sent to an adapter
  | 'running'          // agent process alive
  | 'collecting_evidence'
  | 'reviewing'        // evidence gathered, acceptance being evaluated
  | 'completed'        // acceptance criteria satisfied by evidence
  | 'failed'           // ran but did not satisfy acceptance
  | 'cancelled'
  | 'escalated'        // exceeded retry cap / stuck / needs human
  | 'rejected';        // policy or authorization refusal (no execution)

type RiskLevel = 'read' | 'write' | 'destructive' | 'push';

interface AcceptanceCriterion {
  id: string;
  kind: 'exit_code_zero' | 'tests_pass' | 'diff_nonempty' | 'file_exists'
      | 'file_absent' | 'pattern_in_log' | 'custom';
  params?: Record<string, unknown>;
  description: string;
}

interface Task {
  id: TaskId;
  workflowId: WorkflowId;
  projectId: ProjectId;
  agentId: AgentId | null;        // null until an adapter is chosen
  mode: ExecutionMode;
  title: string;
  description: string;            // planner-authored, sanitized on input
  workingDir: string;             // MUST be an authorized project realpath
  dependsOn: TaskId[];
  scope: {
    files?: string[];             // relative paths; empty = project scope
    branches?: string[];
    allowExpansion: false;        // always false; scope expansion needs new auth
  };
  acceptanceCriteria: AcceptanceCriterion[];
  riskLevel: RiskLevel;
  retryPolicy: { maxRetries: number; backoffMs: number; backoffFactor: number };
  timeoutMs: number;
  createdAt: string;
  updatedAt: string;
  status: TaskStatus;
  attemptCount: number;
  result?: TaskResult;
  approvedAt?: string;
  approvedBy?: string;
}
```

### 2.2 Task result / evidence

```ts
interface TaskResult {
  outcome: 'completed' | 'failed' | 'cancelled' | 'escalated' | 'rejected';
  exitCode: number | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  evidence: EvidenceBundle;
  failure?: { kind: string; message: string; classified: FailureKind };
}

type FailureKind =
  | 'agent_crash' | 'timeout' | 'permission_denied' | 'provider_unavailable'
  | 'non_zero_exit' | 'policy_denied' | 'injection_detected' | 'internal_error';

interface EvidenceBundle {
  logId: string;                  // references evidence artifact
  diff?: { path: string; sha256: string; added: number; removed: number; unified: string };
  testResults?: TestResults;
  filesChanged?: string[];
  metrics?: { peakMemoryMb?: number; outputBytes: number };
}

interface TestResults {
  total: number; passed: number; failed: number; skipped: number;
  durationMs: number;
  suites: Array<{ name: string; passed: number; failed: number; skipped: number }>;
  raw?: string;                   // sanitized, capped
}
```

### 2.3 Project / Agent / Workflow

```ts
interface AuthorizedProject {
  id: ProjectId;
  realpath: string;               // canonical, resolved
  displayName: string;
  authorizedAt: string;
  consentHash: string;
  status: 'active' | 'suspended' | 'revoked';
  lastAccessedAt?: string;
}

interface AgentCapabilities {
  supportsDiff: boolean;
  supportsTestResults: boolean;
  supportsResume: boolean;
  supportsTimeout: boolean;
  supportsStdinPrompt: boolean;
  maxOutputBytes: number;
  version?: string;
}

interface AgentInfo {
  id: AgentId;
  slug: string;
  displayName: string;
  binaryPath: string;
  status: 'probed' | 'unsupported' | 'not_installed' | 'error';
  capabilities?: AgentCapabilities;
  lastProbedAt?: string;
}

interface Workflow {
  id: WorkflowId;
  projectId: ProjectId;
  mode: ExecutionMode;
  name: string;
  status: 'planning' | 'active' | 'paused' | 'completed' | 'cancelled';
  taskOrder: TaskId[];
  createdAt: string;
  updatedAt: string;
}
```

### 2.4 Events (subscription stream)

```ts
type RelayEvent =
  | { type: 'task.created'; taskId: TaskId; at: string }
  | { type: 'task.status_changed'; taskId: TaskId; from: TaskStatus; to: TaskStatus; at: string }
  | { type: 'task.evidence_ready'; taskId: TaskId; at: string }
  | { type: 'task.requires_approval'; taskId: TaskId; riskLevel: RiskLevel; at: string }
  | { type: 'agent.connected'; agentId: AgentId; at: string }
  | { type: 'agent.disconnected'; agentId: AgentId; at: string }
  | { type: 'project.authorized'; projectId: ProjectId; at: string }
  | { type: 'notification'; channel: 'visual' | 'sound' | 'telegram'; severity: 'info'|'warn'|'error'; message: string; at: string }
  | { type: 'workflow.state_changed'; workflowId: WorkflowId; to: string; at: string };
```

## 3. MCP Server ↔ Client (canonical 9-tool contracts)

The authoritative definition of all 9 canonical MCP tools lives in `packages/contracts/src/mcp-registry.ts` (`MCP_TOOL_REGISTRY`) with Draft-07 JSON Schemas in `packages/contracts/src/schemas/`. The operational MCP server is not yet implemented.

| Canonical Tool | JSON Schema File | Legacy Alias | Input (key fields) |
|---|---|---|---|
| `submit_task` | `SubmitTaskSchema.json` | — | `projectId, agentId?, mode, title, description?, workingDir, dependsOn[], acceptanceCriteria[], riskLevel, timeoutMs?` |
| `get_task_status` | `GetTaskStatusSchema.json` | — | `taskId` |
| `get_agent_report` | `GetReportSchema.json` | `get_report` | `taskId` |
| `get_code_diff` | `GetDiffSchema.json` | `get_diff` | `taskId` |
| `get_test_results` | `GetTestResultsSchema.json` | — | `taskId` |
| `request_correction` | `RequestCorrectionSchema.json` | `submit_correction` | `baseTaskId, title, description, acceptanceCriteria[]` |
| `get_task_history` | `GetTaskHistorySchema.json` | `get_history` | `projectId, limit?, cursor?` |
| `list_authorized_projects` | `ListAuthorizedProjectsSchema.json` | — | `includeRevoked?` |
| `list_available_agents` | `ListAvailableAgentsSchema.json` | — | `status?` |

`ExecutionReport` (assembled by the runtime from evidence):

```ts
interface ExecutionReport {
  taskId: TaskId;
  status: TaskStatus;
  outcome?: TaskResult['outcome'];
  summary: string;                // sanitized, planner-facing
  evidence: EvidenceBundle;
  acceptance: Array<{ criterionId: string; satisfied: boolean; detail?: string }>;
  warnings: string[];             // e.g. sanitization flags, truncated output
  generatedAt: string;
}
```

## 4. Local Runtime ↔ MCP Server (internal API)

`packages/local-runtime` exposes an internal typed API (in-process reference, or loopback HTTP with a
bearer token) consumed by the MCP server and desktop main process.

```ts
interface RelayRuntimeApi {
  submitTask(input: SubmitTaskInput): Promise<{ task: Task }>;
  submitCorrection(input: SubmitCorrectionInput): Promise<{ task: Task }>;
  getTask(taskId: TaskId): Promise<Task>;
  getReport(taskId: TaskId): Promise<ExecutionReport>;
  getDiff(taskId: TaskId): Promise<EvidenceBundle['diff'] | null>;
  getTestResults(taskId: TaskId): Promise<TestResults | null>;
  getHistory(filter: { projectId?: ProjectId; limit?: number; cursor?: string }): Promise<HistoryPage>;
  listProjects(): Promise<AuthorizedProject[]>;
  authorizeProject(input: { path: string; consentHash: string }): Promise<AuthorizedProject>;
  listAgents(): Promise<AgentInfo[]>;
  probeAgent(agentId: AgentId): Promise<AgentInfo>;
  approveTask(taskId: TaskId, opts: { by: string; riskLevel: RiskLevel }): Promise<Task>;
  subscribe(events: RelayEvent[]): () => void;   // or EventEmitter
  shutdown(): Promise<void>;
}
```

## 5. Desktop ↔ Runtime (IPC / API)

Electron renderer never talks to the runtime directly. The preload bridge exposes a narrow,
channel-allowlisted API to the renderer:

```ts
interface DesktopBridgeApi {
  listProjects(): Promise<AuthorizedProject[]>;
  chooseAndAuthorizeProject(): Promise<AuthorizedProject | null>;  // native dialog
  listAgents(): Promise<AgentInfo[]>;
  submitTask(input: SubmitTaskInput): Promise<Task>;
  getTask(taskId: TaskId): Promise<Task>;
  getReport(taskId: TaskId): Promise<ExecutionReport>;
  getHistory(filter?: { projectId?: ProjectId }): Promise<HistoryPage>;
  approveTask(taskId: TaskId, riskLevel: RiskLevel): Promise<Task>;
  onTaskEvent(cb: (e: RelayEvent) => void): () => void;
  settings: { get(): Promise<AppSettings>; set(patch: Partial<AppSettings>): Promise<AppSettings> };
}
```

`AppSettings`:

```ts
interface AppSettings {
  notifications: {
    visual: boolean;
    sound: boolean;          // OFF must not disable visual or telegram
    soundVolume: number;     // 0..1
    telegram: boolean;
  };
  telegram: { enabled: boolean; chatId?: string };  // token via credential store, never here
  dashboard: { bindHost: '127.0.0.1' | string; remoteTls: boolean };
  security: { requireApprovalForDestructive: boolean };
}
```

## 6. Adapter interface (`packages/adapters`)

```ts
interface CodingAgentAdapter {
  readonly slug: string;
  readonly displayName: string;
  probe(env: { paths: string[] }): Promise<AgentCapabilities>;
  execute(input: AgentExecutionInput): AsyncIterable<AgentEvent> | Promise<AgentExecutionResult>;
}

interface AgentExecutionInput {
  task: Task;
  agentBinary: string;
  workingDir: string;             // authorized realpath
  prompt: string;                 // planner-authored; already sanitized by caller
  env: Record<string, string>;    // already filtered by Command Execution Policy
  resumeTaskId?: TaskId;          // for corrections
  timeoutMs: number;
  maxOutputBytes: number;
}

interface AgentExecutionResult {
  exitCode: number;
  stdoutLogRef: string;           // capped, sanitized artifact ref
  stderrLogRef: string;
  diff?: { unified: string; added: number; removed: number };
  testResults?: TestResults;
  filesChanged?: string[];
}
```

## 7. Command Execution Policy (`packages/local-runtime/src/security`)

```ts
interface CommandPolicy {
  authorize(input: { binaryPath: string; args: string[]; cwd: string; env: string[] }):
    { allowed: true } | { allowed: false; reason: string };
}
```

Rules enforced (see `SECURITY_MODEL.md` §4): `shell:false`; metachar deny; args within allowlist
pattern; cwd realpath within an authorized project; env subset of allowlist; risk-level approval for
`destructive`/`push`.

## 8. Contract validation strategy

- All cross-boundary payloads are validated by **generated JSON Schemas** (from the TS interfaces in
  `contracts`) at the MCP boundary, the HTTP API boundary, and the IPC bridge boundary.
- A single `validate(contract, payload)` helper raises a typed `ContractError` on mismatch. No
  boundary trusts an unvalidated payload.
- Schemas live in `packages/contracts/src/schemas/`; they are generated and committed so runtime has
  no schema-build dependency.

## 9. Versioning of contracts

- Contracts follow SemVer. A breaking shape change bumps the major version of `@relay/contracts` and
  is negotiated via `capabilities`; a mismatch between runtime and client contract versions is
  surfaced as an error, never silently coerced.
