import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { TaskEvidence } from "@relay/contracts";
import { sha256Hex } from "../database/ids.js";
import { sanitizeUntrustedOutput } from "./sanitizer.js";

const execFileAsync = promisify(execFile);

export interface CollectedGitDiff {
  diff: NonNullable<TaskEvidence["diff"]>;
  filesChanged: string[];
  truncated: boolean;
  redacted: boolean;
}

function isGitWorkTree(dir: string): boolean {
  let current = path.resolve(dir);
  for (let i = 0; i < 16; i++) {
    if (fs.existsSync(path.join(current, ".git"))) {
      return true;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
  return false;
}

/**
 * Safely collects a real unified git diff inside an authorized project directory.
 * Never fabricates diffs; returns null when the directory is not a git repository or has no changes.
 */
export async function collectGitDiff(
  workingDirRealpath: string,
  maxBytes = 262_144,
): Promise<CollectedGitDiff | null> {
  if (!isGitWorkTree(workingDirRealpath)) {
    return null;
  }

  let unifiedRaw: string;
  let filesRaw: string;
  try {
    const diffRes = await execFileAsync("git", ["diff", "--no-color", "--no-ext-diff", "HEAD"], {
      cwd: workingDirRealpath,
      shell: false,
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: maxBytes * 2,
    });
    unifiedRaw = diffRes.stdout ?? "";

    const namesRes = await execFileAsync("git", ["diff", "--name-only", "HEAD"], {
      cwd: workingDirRealpath,
      shell: false,
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 65_536,
    });
    filesRaw = namesRes.stdout ?? "";
  } catch {
    // Fallback for repositories without an initial commit (HEAD missing).
    try {
      const diffRes = await execFileAsync("git", ["diff", "--no-color", "--no-ext-diff"], {
        cwd: workingDirRealpath,
        shell: false,
        windowsHide: true,
        timeout: 10_000,
        maxBuffer: maxBytes * 2,
      });
      unifiedRaw = diffRes.stdout ?? "";

      const namesRes = await execFileAsync("git", ["diff", "--name-only"], {
        cwd: workingDirRealpath,
        shell: false,
        windowsHide: true,
        timeout: 10_000,
        maxBuffer: 65_536,
      });
      filesRaw = namesRes.stdout ?? "";
    } catch {
      return null;
    }
  }

  if (!unifiedRaw.trim()) {
    return null;
  }

  const sanitized = sanitizeUntrustedOutput(unifiedRaw, maxBytes);
  const lines = sanitized.text.split(/\r?\n/);
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      added++;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      removed++;
    }
  }

  const filesChanged = filesRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.includes(".."));

  return {
    diff: {
      path: filesChanged[0] ?? ".",
      sha256: sha256Hex(sanitized.text),
      added,
      removed,
      unified: sanitized.text,
    },
    filesChanged,
    truncated: sanitized.truncated,
    redacted: sanitized.redacted,
  };
}
