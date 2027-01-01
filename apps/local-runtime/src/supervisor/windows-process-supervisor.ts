/**
 * apps/local-runtime/src/supervisor/windows-process-supervisor.ts
 * Windows process-tree termination via the OS-native `taskkill` utility.
 *
 * Windows has no POSIX process groups and no signals. `taskkill /T /PID <pid>` terminates the
 * target process AND its descendants (tree). `taskkill /F` forces termination without a graceful
 * shutdown. This module wraps that native utility and verifies actual process exit; it never
 * reports success merely because a timer elapsed.
 *
 * Why `taskkill` rather than a Job Object native addon:
 * - No correctly-maintained, Node 22-compatible npm module providing Win32 Job Objects is
 *   available in this repository's dependency tree. Inventing/pretending such an API exists
 *   (as earlier revisions did with a non-existent `win32yjs` module) is unsafe and was removed.
 * - `taskkill.exe` ships with every supported Windows 10/11 installation and is a documented,
 *   supported Win32-native mechanism for tree termination.
 * - It requires no native compilation, so it works on the same Node runtime as the rest of the
 *   project without ABI risk.
 *
 * The terminator still verifies that the target PID actually exited after termination.
 */

import { platform } from "node:os";
import { execFile, type ChildProcess } from "node:child_process";
import { isProcessAlive } from "../recovery/recovery-service.js";

export type WindowsTerminatorStrategy = "windows_taskkill" | "posix_process_group";

export interface WindowsProcessTreeTerminator {
  strategy: WindowsTerminatorStrategy;
  signalTree(child: ChildProcess, signal: NodeJS.Signals): boolean;
  terminateTree(child: ChildProcess, signal: NodeJS.Signals, graceMs: number): Promise<boolean>;
}

function runTaskkill(pid: number, force: boolean): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const args = ["/PID", String(pid), "/T"];
    if (force) {
      args.push("/F");
    }
    execFile("taskkill", args, { windowsHide: true, timeout: 10_000 }, (err) => {
      // taskkill exits non-zero if the process is already gone; that is not a failure for us
      // provided the process is actually dead (checked by the caller).
      resolve(!err);
    });
  });
}

/**
 * Poll until the target PID is no longer alive or the deadline passes.
 * Returns true if the process exited within the budget.
 */
async function waitForExit(pid: number, budgetMs: number): Promise<boolean> {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return !isProcessAlive(pid);
}

export function createWindowsProcessTreeTerminator(): WindowsProcessTreeTerminator {
  if (platform() !== "win32") {
    // Non-Windows: no-op. The POSIX process-group terminator in process-supervisor.ts is used.
    return {
      strategy: "posix_process_group",
      signalTree: () => true,
      terminateTree: async () => true,
    };
  }

  /**
   * Signal the process tree. On Windows there is no graceful signal, so `signalTree` only
   * initiates termination when explicitly called for SIGKILL; graceful-then-force is handled
   * by `terminateTree`.
   */
  function signalTree(child: ChildProcess, signal: NodeJS.Signals): boolean {
    const pid = child.pid;
    if (pid === undefined || pid <= 0) {
      return false;
    }
    // For a "force" request use `/F`; otherwise attempt a graceful tree kill via `/T`.
    const force = signal === "SIGKILL";
    // Fire-and-forget: we cannot await inside a sync method; terminateTree is the verified path.
    void runTaskkill(pid, force);
    return true;
  }

  /**
   * Terminate the full process tree, verifying actual exit.
   * 1. Graceful tree termination (`taskkill /T /PID`) where supported.
   * 2. Wait up to `graceMs` for exit.
   * 3. Forced tree termination (`taskkill /T /F /PID`) if still alive.
   * 4. Verify the PID is gone.
   */
  async function terminateTree(
    child: ChildProcess,
    _signal: NodeJS.Signals,
    graceMs: number,
  ): Promise<boolean> {
    const pid = child.pid;
    if (pid === undefined || pid <= 0) {
      return false;
    }

    // Already exited?
    if (!isProcessAlive(pid)) {
      return true;
    }

    // 1. Graceful termination attempt (no /F).
    await runTaskkill(pid, false);

    // 2. Wait for exit within grace period.
    if (await waitForExit(pid, Math.max(graceMs, 200))) {
      return true;
    }

    // 3. Force terminate the tree.
    await runTaskkill(pid, true);

    // 4. Verify forced termination took effect.
    return await waitForExit(pid, Math.min(Math.max(graceMs, 500), 5000));
  }

  return {
    strategy: "windows_taskkill",
    signalTree,
    terminateTree,
  };
}
