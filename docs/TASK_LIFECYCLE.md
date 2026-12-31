# AUTONOMOUS-PROJECT-RELAY — Task Lifecycle & Workflow State Model

> Status: DRAFT (v0.1.0) · Scope: Prompt 01
> Defines the task state machine, transitions, retry/escalation semantics, acceptance gating,
> and workflow-level state. The engine is the **only** writer of this state.

## 1. Task state machine

```text
                  ┌────────────────────────────────────────────────────────────┐
                  │                                                           │
   submit ──▶ created ──▶ queued ──▶ blocked_waiting_deps ──▶ awaiting_approval
                  │          │              │                     │
                  │          │              ▼                     ▼
                  │          │          (deps resolved)      approve (risk)
                  │          │              └────────┬─────────┘
                  │          │                       ▼
                  │          └──────────────────▶ dispatched ──▶ running
                  │                                    │            │
                  │                                    │            ▼
                  │                                    │       collecting_evidence
                  │                                    │            │
                  │                                    │            ▼
                  │                                    │        reviewing ──▶ completed
                  │                                    │            │
                  │                                    │            ▼
                  │                                    │          failed
                  │                                    │            │
                  │                                    │   (retries left? ──▶ queued
                  │                                    │        └─────▶ escalated)
                  │                                    │
                  └──(policy/cancel)──▶ rejected ◀─────┘
                                                      │
                          cancel / escalate            ▼
                              └──────────────▶ cancelled / escalated
```

**Terminal states:** `completed`, `failed`, `cancelled`, `escalated`, `rejected`.
**Non-terminal:** `created`, `queued`, `blocked_waiting_deps`, `awaiting_approval`, `dispatched`,
`running`, `collecting_evidence`, `reviewing`.

### Transition table (valid edges only)

| From | To | Trigger |
|---|---|---|
| created | queued | Accepted into queue (deps empty or already terminal) |
| created | rejected | Policy/authorization refusal at submission |
| queued | blocked_waiting_deps | Dependency exists and not terminal |
| blocked_waiting_deps | queued | All dependencies reached terminal state |
| queued | awaiting_approval | Risk level `destructive`/`push` and approval required |
| queued | dispatched | Adapter selected, no approval needed |
| awaiting_approval | dispatched | Approval granted (`approveTask`) |
| awaiting_approval | rejected | Approval denied or timed out |
| dispatched | running | Child process spawned successfully |
| dispatched | failed | Spawn failure (classified) |
| running | collecting_evidence | Process exited; evidence being gathered |
| running | failed | Crash/timeout/permission denied (classified) |
| collecting_evidence | reviewing | Evidence bundle assembled |
| collecting_evidence | failed | Evidence collection error |
| reviewing | completed | All acceptance criteria satisfied by evidence |
| reviewing | failed | Evidence exists but acceptance not satisfied |
| failed | queued | Retry available (attemptCount < maxRetries) |
| failed | escalated | Retry cap exceeded |
| any non-terminal | cancelled | Explicit user/MCP cancel |
| any non-terminal | escalated | Stuck/heartbeat lost beyond grace period |

### Transition invariants (enforced by the engine)

1. A transition is **rejected** if the `from` state does not match the task's actual state (no
   concurrent writers; single-writer guarantee).
2. `completed` requires `evidence` present **and** every `acceptanceCriterion` evaluated `satisfied`.
   `reviewing → completed` is the only path to `completed`; it is impossible to reach `completed`
   without evidence (this is the "never mark complete without evidence" rule).
3. `escalated` is reachable from any non-terminal state but **not** from a terminal state except
   `failed` (retry exhaustion).
4. `rejected` implies no process was ever spawned (authorization happened before dispatch).
5. Every transition appends a `task_events` row (append-only event log) and checkpoints the task row.

## 2. Acceptance gating

A task is `completed` only if **all** declared acceptance criteria are satisfied by the evidence
bundle. Criteria are evaluated by the engine against collected evidence:

| Criterion kind | Evaluated against | Satisfied when |
|---|---|---|
| `exit_code_zero` | `result.exitCode` | `exitCode === 0` |
| `tests_pass` | `evidence.testResults` | exists and `failed === 0` |
| `diff_nonempty` | `evidence.diff` | diff exists and `added + removed > 0` |
| `file_exists` | `filesChanged` / filesystem (read-only, within scope) | target file exists in working dir |
| `file_absent` | filesystem (read-only, within scope) | target file does not exist |
| `pattern_in_log` | `evidence.log` | sanitized log matches pattern |
| `custom` | adapter-provided metric | adapter returns satisfied |

- If any criterion cannot be evaluated (missing evidence), it is treated as **not satisfied**, and the
  task goes to `failed` (or `escalated` if retries exhausted) — never silently passed.
- Acceptance evaluation output is recorded in the report (`acceptance[]`), including per-criterion
  `satisfied` + `detail`.

## 3. Retry and escalation semantics

- `retryPolicy = { maxRetries, backoffMs, backoffFactor }`; default e.g. `{ maxRetries: 2,
  backoffMs: 30_000, backoffFactor: 2 }`.
- On `failed`, if `attemptCount < maxRetries`, transition to `queued` (after backoff), increment
  `attemptCount`. On `failed` with `attemptCount >= maxRetries`, transition to `escalated`.
- **Escalation** means the task is surfaced as needing human attention (desktop alert + dashboard
  banner + notification across enabled channels). It is never silently retried forever.
- **Failure classification** (recorded as `failure.classified`):
  - `agent_crash` — process exited with a signal / nonzero without expected output.
  - `timeout` — wall clock exceeded `timeoutMs`.
  - `permission_denied` — spawn EACCES / policy denial at execution time.
  - `provider_unavailable` — adapter probe fails or agent binary missing at dispatch.
  - `non_zero_exit` — exit code nonzero but no crash signal.
  - `policy_denied` — Command Execution Policy refused.
  - `injection_detected` — prompt-injection guard flagged untrusted content.
  - `internal_error` — engine/DB error.
- **Bounded retries + escalation** apply to repeated failures, missing permissions, crashes, and
  unavailable providers alike — all respect the same cap. A provider that is permanently unavailable
  escalates rather than looping.

## 4. Dependency tracking

- `dependsOn: TaskId[]`. A task may be `queued` only when all dependencies are in a terminal state.
- `continuous_project` workflows use an ordered plan where each task typically depends on the previous
  one (planning → implementation → test → review).
- `request_correction` always sets `dependsOn: [baseTaskId]` and mode `task_completion`, so a
  correction cannot run before the task it corrects reaches a terminal state.
- **Dependency cycles** are rejected at submission (graph is validated to be acyclic).
- A dependency that ends `failed`/`escalated`/`rejected` blocks its dependents from dispatch; the
  dependent transitions to `blocked_waiting_deps` indefinitely (or to `escalated` after a configurable
  wait), and a human resolves it. Dependents are never auto-dispatched on a failed dependency.

## 5. Workflow state model (continuous project mode)

```ts
interface Workflow {
  id: WorkflowId;
  projectId: ProjectId;
  mode: 'continuous_project' | 'task_completion';
  name: string;
  status: 'planning' | 'active' | 'paused' | 'completed' | 'cancelled';
  taskOrder: TaskId[];         // declared plan sequence
  currentIndex: number;        // pointer into taskOrder
  createdAt: string;
  updatedAt: string;
}
```

- **planning → active** when the plan is accepted and the first task dispatches.
- **active** advances `currentIndex` as each task in `taskOrder` reaches a terminal state and its
  dependents unblock. A workflow only advances on evidence-backed terminal states.
- **active → completed** when every task in `taskOrder` is `completed`.
- **active → paused** on user/MCP pause; the engine stops dispatching new tasks but does not kill a
  running agent.
- **active → cancelled** on explicit cancel; in-flight tasks are `cancelled`.
- A workflow with any `escalated`/`rejected` task surfaces a blocking alert and does **not** advance
  past that point without human resolution.

## 6. State persistence & recovery

- Every transition is checkpointed (task row + event row) in SQLite **before** the transition's side
  effects complete where practical (write-ahead intent), so recovery can reconcile.
- **On restart:** the engine loads tasks in non-terminal states and:
  - `running`/`dispatched`/`collecting_evidence` → mark `interrupted`, then either **resume** (if the
    adapter supports `resume` and a resume token exists) or transition to `failed`
    (`agent_crash`) and apply the retry policy.
  - `queued`/`created`/`blocked_waiting_deps`/`awaiting_approval` → re-enqueue / re-evaluate; state is
    preserved.
- Orphan child processes from a crashed runtime are detected (PID + command-line scan against the
  supervisor's registry) and terminated before a new task touches the same project directory.

## 7. Concurrency model

- One runtime instance per project directory at a time (advisory lock in the DB). A second dispatch
  to the same directory is queued, not run in parallel — this prevents two agents writing the same
  files concurrently.
- The engine processes the queue with a bounded concurrency (default 1) to avoid file conflicts;
  parallelism across distinct project directories is allowed.

## 8. Evidence lifecycle

```text
spawn → stdout/stderr captured to capped files → process exit → diff computed (git diff in working
dir against the pre-task ref) → test results parsed (adapter- or policy-declared command) →
content-hashed → evidence bundle recorded → acceptance evaluated → report assembled
```

- Diff is computed against a pre-task reference (the working dir's HEAD or a recorded snapshot hash),
  so only this task's changes are attributed to it.
- All evidence artifacts are content-hashed (`sha256`); the hash is recorded in the audit log.
- Evidence artifacts are retained for the history window (configurable) and are exportable.
