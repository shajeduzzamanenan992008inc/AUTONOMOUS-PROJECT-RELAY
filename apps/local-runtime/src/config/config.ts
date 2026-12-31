import path from "node:path";

export interface RuntimeConfig {
  /** Path to SQLite database file, or ":memory:" for tests. */
  databasePath: string;
  /** Canonical directory where the runtime itself resides (never authorizable). */
  runtimeInstallDir: string;
  /** Default wall-clock timeout for supervised processes (ms). */
  defaultTimeoutMs: number;
  /** Maximum allowed timeout for any single execution (ms). */
  maxTimeoutMs: number;
  /** Maximum captured stdout/stderr bytes per stream. */
  maxOutputBytes: number;
  /** Graceful SIGTERM grace window before forced termination (ms). */
  killGraceMs: number;
  /** Maximum concurrent running tasks per authorized project directory. */
  maxConcurrentPerProject: number;
  /** Default environment variable names allowed through to child processes. */
  defaultEnvAllowlist: readonly string[];
  /** Explicit forbidden root/system directories (in addition to filesystem roots). */
  forbiddenDirectories: readonly string[];
  /** Optional allowlist of trusted executable parent directories (empty = exact template path only). */
  trustedExecutableDirs: readonly string[];
  /** Whether UNC/network share paths may be authorized (default false: fail closed). */
  allowUncPaths: boolean;
  /** Default retry policy applied when a task omits one. */
  defaultRetryPolicy: {
    maxRetries: number;
    backoffMs: number;
    backoffFactor: number;
  };
}

export const DEFAULT_ENV_ALLOWLIST: readonly string[] = [
  "PATH",
  "PATHEXT",
  "SYSTEMROOT",
  "WINDIR",
  "COMSPEC",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "NODE_ENV",
];

export const DEFAULT_FORBIDDEN_DIRECTORIES: readonly string[] =
  process.platform === "win32"
    ? ["C:\\Windows", "C:\\Program Files", "C:\\Program Files (x86)"]
    : ["/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/proc", "/sys", "/dev"];

export function createRuntimeConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    databasePath: overrides.databasePath ?? path.resolve(process.cwd(), "relay.db"),
    runtimeInstallDir: overrides.runtimeInstallDir ?? path.resolve(process.cwd()),
    defaultTimeoutMs: overrides.defaultTimeoutMs ?? 300_000,
    maxTimeoutMs: overrides.maxTimeoutMs ?? 3_600_000,
    maxOutputBytes: overrides.maxOutputBytes ?? 1_048_576,
    killGraceMs: overrides.killGraceMs ?? 5_000,
    maxConcurrentPerProject: overrides.maxConcurrentPerProject ?? 1,
    defaultEnvAllowlist: overrides.defaultEnvAllowlist ?? DEFAULT_ENV_ALLOWLIST,
    forbiddenDirectories: overrides.forbiddenDirectories ?? DEFAULT_FORBIDDEN_DIRECTORIES,
    trustedExecutableDirs: overrides.trustedExecutableDirs ?? [],
    allowUncPaths: overrides.allowUncPaths ?? false,
    defaultRetryPolicy: overrides.defaultRetryPolicy ?? {
      maxRetries: 2,
      backoffMs: 30_000,
      backoffFactor: 2,
    },
  };
}
