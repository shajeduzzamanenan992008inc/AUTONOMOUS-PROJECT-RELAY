import path from "node:path";

export type McpTransportMode = "stdio" | "http";

export interface McpServerConfig {
  /** SQLite database file path used by LocalRuntime. */
  dbPath: string;
  /** Explicitly configured authorized project directories opted in via env or caller config. */
  authorizedProjects: string[];
  /** Transport mode (default: "stdio"). */
  transport: McpTransportMode;
  /** Loopback bind address for optional local HTTP transport (default: "127.0.0.1"). */
  mcpHost: string;
  /** TCP port for optional local HTTP transport (default: 3100). */
  mcpPort: number;
  /** Optional Bearer token required for local HTTP transport requests. */
  authToken?: string;
  /** Optional PEM certificate and private key for loopback HTTPS transport. */
  httpsCertPath?: string;
  httpsKeyPath?: string;
  /** Maximum sanitized stdout/stderr/diff bytes returned by MCP tools (default: 262_144). */
  maxOutputBytes: number;
  /** Optional CLI binary path overrides (absolute paths only). */
  claudeExecutablePath?: string;
  codexExecutablePath?: string;
  geminiExecutablePath?: string;
  /** Whether submit_task automatically dispatches immediately via pipeline (default: false). */
  autoExecuteSubmittedTasks: boolean;
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === "127.0.0.1" || normalized === "localhost" || normalized === "::1";
}

export function loadMcpServerConfigFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): McpServerConfig {
  const dbPath =
    env.RELAY_DB_PATH && env.RELAY_DB_PATH.trim().length > 0
      ? path.resolve(env.RELAY_DB_PATH.trim())
      : path.resolve(process.cwd(), ".relay", "relay.db");

  const authorizedProjects = (env.RELAY_AUTHORIZED_PROJECTS ?? "")
    .split(path.delimiter === ";" ? ";" : ",")
    .flatMap((entry) => entry.split(","))
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && path.isAbsolute(entry));

  const transportRaw = (env.RELAY_MCP_TRANSPORT ?? "stdio").trim().toLowerCase();
  const transport: McpTransportMode = transportRaw === "http" ? "http" : "stdio";

  const mcpHost = (env.RELAY_MCP_HOST ?? "127.0.0.1").trim();
  const parsedPort = Number.parseInt(env.RELAY_MCP_PORT ?? "3100", 10);
  const mcpPort =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65_535 ? parsedPort : 3100;

  const authToken =
    env.RELAY_MCP_TOKEN && env.RELAY_MCP_TOKEN.trim().length > 0
      ? env.RELAY_MCP_TOKEN.trim()
      : undefined;
  const httpsCertPath = env.RELAY_HTTPS_CERT_PATH?.trim()
    ? path.resolve(env.RELAY_HTTPS_CERT_PATH.trim())
    : undefined;
  const httpsKeyPath = env.RELAY_HTTPS_KEY_PATH?.trim()
    ? path.resolve(env.RELAY_HTTPS_KEY_PATH.trim())
    : undefined;

  return {
    dbPath,
    authorizedProjects,
    transport,
    mcpHost,
    mcpPort,
    ...(authToken ? { authToken } : {}),
    ...(httpsCertPath ? { httpsCertPath } : {}),
    ...(httpsKeyPath ? { httpsKeyPath } : {}),
    maxOutputBytes: 262_144,
    ...(env.RELAY_CLAUDE_BIN?.trim() ? { claudeExecutablePath: env.RELAY_CLAUDE_BIN.trim() } : {}),
    ...(env.RELAY_CODEX_BIN?.trim() ? { codexExecutablePath: env.RELAY_CODEX_BIN.trim() } : {}),
    ...(env.RELAY_GEMINI_BIN?.trim() ? { geminiExecutablePath: env.RELAY_GEMINI_BIN.trim() } : {}),
    autoExecuteSubmittedTasks: false,
  };
}
