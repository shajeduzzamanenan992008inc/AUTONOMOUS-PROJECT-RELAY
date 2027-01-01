import { TaskMode } from "@relay/contracts";

export interface ExecutionModeDetection {
  mode: TaskMode;
  reason: string;
  confidence: "high" | "medium" | "low";
  requiresClarification: boolean;
}

const CONTINUOUS_PATTERNS: RegExp[] = [
  /\bentire\s+(project|application|app|system|codebase)\b/i,
  /\bcomplete\s+(the\s+)?(entire|whole|complete|full)\b/i,
  /\bfinish\s+(the\s+)?(entire|whole|remaining|complete)\b/i,
  /\b(all\s+remaining|remaining\s+project\s+work|build\s+all\s+(remaining\s+)?(features|modules))\b/i,
  /\bcontinuous\s+project\b/i,
  /\bcomplete\s+the\s+project\b/i,
  /\bend[\s-]to[\s-]end\s+project\b/i,
];

const TASK_PATTERNS: RegExp[] = [
  /\b(fix|repair|correct)\s+(one|this|a|the)\s+(specific\s+)?(bug|issue|error)\b/i,
  /\b(build|implement|create|add)\s+(the\s+|a\s+|one\s+)?(login|auth\w*|api|module|feature|notification)\b/i,
  /\bcomplete\s+(one|this|the)\s+(api|module|feature|task)\b/i,
  /\baudit\s+(the\s+)?(repository|repo|project)\s+only\b/i,
  /\bonly\s+(this|one)\s+(task|module|feature|bug)\b/i,
];

/**
 * Automatically selects the execution mode for a user instruction.
 * Ambiguous instructions that could change project scope return requiresClarification=true.
 */
export function detectExecutionMode(instruction: string): ExecutionModeDetection {
  const text = instruction.trim();
  if (text.length === 0) {
    return {
      mode: TaskMode.TaskCompletion,
      reason: "Empty instruction cannot expand to project-wide scope",
      confidence: "low",
      requiresClarification: true,
    };
  }

  const continuousHit = CONTINUOUS_PATTERNS.some((pattern) => pattern.test(text));
  const taskHit = TASK_PATTERNS.some((pattern) => pattern.test(text));

  if (continuousHit && !taskHit) {
    return {
      mode: TaskMode.ContinuousProject,
      reason: "Instruction requests full project or remaining-work completion",
      confidence: "high",
      requiresClarification: false,
    };
  }

  if (taskHit && !continuousHit) {
    return {
      mode: TaskMode.TaskCompletion,
      reason: "Instruction requests a single bounded task or module",
      confidence: "high",
      requiresClarification: false,
    };
  }

  if (continuousHit && taskHit) {
    return {
      mode: TaskMode.TaskCompletion,
      reason: "Instruction mixes full-project and single-task signals; narrow scope selected",
      confidence: "low",
      requiresClarification: true,
    };
  }

  return {
    mode: TaskMode.TaskCompletion,
    reason: "No project-wide completion request detected; defaulting to narrow task scope",
    confidence: "medium",
    requiresClarification: false,
  };
}
