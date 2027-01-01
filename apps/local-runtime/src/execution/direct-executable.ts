/**
 * apps/local-runtime/src/execution/direct-executable.ts
 * Cross-platform direct executable launch strategy (D0-A).
 *
 * Security rules:
 * - Never use a shell (`shell: true`) to start an agent or probe it.
 * - Preserve argv boundaries exactly as the caller constructed them.
 * - On POSIX the kernel honours `#!` scripts, so the executable runs directly.
 * - On Windows only two safe cases exist without a shell:
 *   1. A native `.exe` / `.com` binary is spawned directly.
 *   2. A script whose first line is a Node.js shebang
 *      (`#!/usr/bin/env node`, `#!/usr/bin/node`, `#!node`, ...) is started with
 *      the trusted Node.js executable (`process.execPath`) and the script path
 *      prepended to argv.
 * - Windows batch shims (`.cmd` / `.bat`) are rejected. Launching them requires
 *   `cmd.exe`, which would re-introduce shell parsing of untrusted prompt
 *   arguments. They fail closed with an explicit error instead.
 * - The script path is still the policy-allowlisted, SHA-256-verified executable;
 *   this helper only chooses how the already-authorized file is started.
 */

import fs from "node:fs";
import path from "node:path";

const SHEBANG_PROBE_BYTES = 256;

export type DirectExecutableLaunchMode = "direct" | "node-shebang";

export interface DirectExecutableLaunch {
  command: string;
  args: string[];
  mode: DirectExecutableLaunchMode;
}

export interface DirectExecutableLaunchOptions {
  /** Override for deterministic tests; defaults to `process.platform`. */
  platform?: NodeJS.Platform;
  /** Node.js executable used for Node-shebang scripts; defaults to `process.execPath`. */
  nodeExecutable?: string;
}

export class UnsupportedWindowsExecutableError extends Error {
  public readonly executablePath: string;

  constructor(executablePath: string, reason: string) {
    super(`Direct launch not supported on Windows for '${executablePath}': ${reason}`);
    this.name = "UnsupportedWindowsExecutableError";
    this.executablePath = executablePath;
  }
}

function readShebangInterpreter(executablePath: string): string | null {
  const fd = fs.openSync(executablePath, "r");
  try {
    const buffer = Buffer.alloc(SHEBANG_PROBE_BYTES);
    const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (bytesRead < 3 || buffer[0] !== 0x23 || buffer[1] !== 0x21) {
      return null;
    }
    const firstLine = buffer.subarray(0, bytesRead).toString("utf8").split(/\r?\n/, 1)[0] ?? "";
    const body = firstLine.slice(2).trim();
    if (body.length === 0) {
      return null;
    }
    const tokens = body.split(/\s+/);
    let interpreter = tokens[0] ?? "";
    if (interpreter.split(/[\\/]/).pop()?.toLowerCase() === "env") {
      const candidate = tokens.slice(1).find((token) => !token.startsWith("-"));
      if (!candidate) {
        return null;
      }
      interpreter = candidate;
    }
    return interpreter;
  } finally {
    fs.closeSync(fd);
  }
}

function isNodeInterpreter(interpreter: string): boolean {
  const base = interpreter.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  return base === "node" || base === "node.exe";
}

/**
 * Chooses a shell-free launch plan for an already-authorized executable path.
 * Throws for paths that cannot be launched directly and safely.
 */
export function resolveDirectExecutableLaunch(
  executablePath: string,
  args: readonly string[],
  options: DirectExecutableLaunchOptions = {},
): DirectExecutableLaunch {
  if (!executablePath || executablePath.includes("\0") || !path.isAbsolute(executablePath)) {
    throw new Error("Direct launch requires an absolute executable path without NUL bytes");
  }

  const safeArgs = [...args];
  const platform = options.platform ?? process.platform;

  if (platform !== "win32") {
    return { command: executablePath, args: safeArgs, mode: "direct" };
  }

  const lower = executablePath.toLowerCase();
  if (lower.endsWith(".exe") || lower.endsWith(".com")) {
    return { command: executablePath, args: safeArgs, mode: "direct" };
  }

  if (lower.endsWith(".cmd") || lower.endsWith(".bat")) {
    throw new UnsupportedWindowsExecutableError(
      executablePath,
      "Windows batch shims require cmd.exe; configure a native .exe or a Node.js script instead",
    );
  }

  let interpreter: string | null;
  try {
    interpreter = readShebangInterpreter(executablePath);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new UnsupportedWindowsExecutableError(
      executablePath,
      `executable file could not be read (${message})`,
    );
  }

  if (interpreter === null || !isNodeInterpreter(interpreter)) {
    throw new UnsupportedWindowsExecutableError(
      executablePath,
      "only .exe/.com binaries or Node.js shebang scripts can be launched without a shell",
    );
  }

  const nodeExecutable = options.nodeExecutable ?? process.execPath;
  return {
    command: nodeExecutable,
    args: [executablePath, ...safeArgs],
    mode: "node-shebang",
  };
}
