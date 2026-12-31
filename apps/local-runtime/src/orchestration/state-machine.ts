import { TaskStatus } from "@relay/contracts";

export const TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  TaskStatus.Completed,
  TaskStatus.Failed,
  TaskStatus.Cancelled,
  TaskStatus.Escalated,
  TaskStatus.Rejected,
]);

export const NON_TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  TaskStatus.Created,
  TaskStatus.Queued,
  TaskStatus.BlockedWaitingDeps,
  TaskStatus.AwaitingApproval,
  TaskStatus.Dispatched,
  TaskStatus.Running,
  TaskStatus.CollectingEvidence,
  TaskStatus.Reviewing,
]);

/**
 * Authoritative task transition table matching docs/TASK_LIFECYCLE.md §1.
 */
const ALLOWED_EXPLICIT_TRANSITIONS: Readonly<Record<TaskStatus, ReadonlySet<TaskStatus>>> = {
  [TaskStatus.Created]: new Set([TaskStatus.Queued, TaskStatus.Rejected]),
  [TaskStatus.Queued]: new Set([
    TaskStatus.BlockedWaitingDeps,
    TaskStatus.AwaitingApproval,
    TaskStatus.Dispatched,
  ]),
  [TaskStatus.BlockedWaitingDeps]: new Set([TaskStatus.Queued]),
  [TaskStatus.AwaitingApproval]: new Set([TaskStatus.Dispatched, TaskStatus.Rejected]),
  [TaskStatus.Dispatched]: new Set([TaskStatus.Running, TaskStatus.Failed]),
  [TaskStatus.Running]: new Set([TaskStatus.CollectingEvidence, TaskStatus.Failed]),
  [TaskStatus.CollectingEvidence]: new Set([TaskStatus.Reviewing, TaskStatus.Failed]),
  [TaskStatus.Reviewing]: new Set([TaskStatus.Completed, TaskStatus.Failed]),
  [TaskStatus.Failed]: new Set([TaskStatus.Queued, TaskStatus.Escalated]),
  [TaskStatus.Completed]: new Set(),
  [TaskStatus.Cancelled]: new Set(),
  [TaskStatus.Escalated]: new Set(),
  [TaskStatus.Rejected]: new Set(),
};

export function isTerminalStatus(status: TaskStatus): boolean {
  return TERMINAL_TASK_STATUSES.has(status);
}

export function isValidTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) {
    return false;
  }
  if (ALLOWED_EXPLICIT_TRANSITIONS[from].has(to)) {
    return true;
  }
  // Per docs/TASK_LIFECYCLE.md §1: any non-terminal state may transition to cancelled or escalated.
  if (
    NON_TERMINAL_TASK_STATUSES.has(from) &&
    (to === TaskStatus.Cancelled || to === TaskStatus.Escalated)
  ) {
    return true;
  }
  return false;
}
