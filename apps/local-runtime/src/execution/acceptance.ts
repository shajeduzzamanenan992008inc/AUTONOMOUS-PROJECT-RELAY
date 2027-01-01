import fs from "node:fs";
import path from "node:path";
import type { AcceptanceCriterion, TaskEvidence } from "@relay/contracts";
import { isPathWithin } from "../authorization/project-authorization.js";

export interface AcceptanceEvaluationItem {
  criterionId: string;
  kind: AcceptanceCriterion["kind"];
  satisfied: boolean;
  detail: string;
}

export interface AcceptanceEvaluationContext {
  exitCode: number | null;
  evidence: TaskEvidence;
  sanitizedLog?: string;
  workingDirRealpath: string;
  customResults?: Record<string, { satisfied: boolean; detail?: string }>;
}

function resolveSafeFileInProject(workingDirRealpath: string, target: string): string | null {
  if (!target || target.includes("\0")) {
    return null;
  }
  const candidate = path.isAbsolute(target) ? target : path.resolve(workingDirRealpath, target);
  if (candidate.split(/[\\/]+/).includes("..")) {
    return null;
  }
  if (!isPathWithin(workingDirRealpath, candidate)) {
    return null;
  }
  if (fs.existsSync(candidate)) {
    try {
      const real = fs.realpathSync(candidate);
      if (!isPathWithin(workingDirRealpath, real)) {
        return null;
      }
      return real;
    } catch {
      return null;
    }
  }
  return candidate;
}

export function evaluateAcceptanceCriteria(
  criteria: readonly AcceptanceCriterion[],
  ctx: AcceptanceEvaluationContext,
): { allSatisfied: boolean; items: AcceptanceEvaluationItem[] } {
  const items: AcceptanceEvaluationItem[] = criteria.map((criterion) => {
    switch (criterion.kind) {
      case "exit_code_zero": {
        const ok = ctx.exitCode === 0;
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok ? "Exit code is 0" : `Expected exit code 0, got ${String(ctx.exitCode)}`,
        };
      }
      case "tests_pass": {
        const tests = ctx.evidence.testResults;
        if (!tests) {
          return {
            criterionId: criterion.id,
            kind: criterion.kind,
            satisfied: false,
            detail: "Missing test results evidence",
          };
        }
        const ok = tests.failed === 0 && tests.total > 0;
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok
            ? `All tests passed (${tests.passed}/${tests.total})`
            : `Tests did not pass (passed=${tests.passed}, failed=${tests.failed}, total=${tests.total})`,
        };
      }
      case "diff_nonempty": {
        const diff = ctx.evidence.diff;
        const total = diff ? diff.added + diff.removed : 0;
        const ok = Boolean(diff && total > 0);
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok ? `Diff has ${total} changed lines` : "Diff evidence is missing or empty",
        };
      }
      case "file_exists": {
        const target = typeof criterion.params?.path === "string" ? criterion.params.path : "";
        const resolved = resolveSafeFileInProject(ctx.workingDirRealpath, target);
        if (!resolved) {
          return {
            criterionId: criterion.id,
            kind: criterion.kind,
            satisfied: false,
            detail: "Invalid or out-of-scope file path",
          };
        }
        const ok = fs.existsSync(resolved);
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok ? `File exists: ${target}` : `File not found: ${target}`,
        };
      }
      case "file_absent": {
        const target = typeof criterion.params?.path === "string" ? criterion.params.path : "";
        const resolved = resolveSafeFileInProject(ctx.workingDirRealpath, target);
        if (!resolved) {
          return {
            criterionId: criterion.id,
            kind: criterion.kind,
            satisfied: false,
            detail: "Invalid or out-of-scope file path",
          };
        }
        const ok = !fs.existsSync(resolved);
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok ? `File is absent: ${target}` : `File still exists: ${target}`,
        };
      }
      case "pattern_in_log": {
        const pattern =
          typeof criterion.params?.pattern === "string" ? criterion.params.pattern : "";
        if (!pattern || ctx.sanitizedLog === undefined) {
          return {
            criterionId: criterion.id,
            kind: criterion.kind,
            satisfied: false,
            detail: "Missing log evidence or pattern parameter",
          };
        }
        const ok = ctx.sanitizedLog.includes(pattern);
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: ok,
          detail: ok ? `Log contains expected pattern` : `Log does not contain expected pattern`,
        };
      }
      case "custom": {
        const result = ctx.customResults?.[criterion.id];
        if (!result) {
          return {
            criterionId: criterion.id,
            kind: criterion.kind,
            satisfied: false,
            detail: "No custom evaluation evidence provided",
          };
        }
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: result.satisfied,
          detail: result.detail ?? (result.satisfied ? "Satisfied" : "Not satisfied"),
        };
      }
      default: {
        return {
          criterionId: criterion.id,
          kind: criterion.kind,
          satisfied: false,
          detail: "Unsupported acceptance criterion kind",
        };
      }
    }
  });

  return {
    allSatisfied: items.every((item) => item.satisfied),
    items,
  };
}
