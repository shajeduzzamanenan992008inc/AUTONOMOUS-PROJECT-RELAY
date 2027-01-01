import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import fs from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isLoopbackHost } from "./config.js";

export interface ActiveStdioHandle {
  transport: StdioServerTransport;
  close(): Promise<void>;
}

/**
 * Connects the MCP Server to standard input/output (local default transport).
 * Note: stdout is strictly reserved for MCP JSON-RPC frames; log diagnostics to stderr only.
 */
export async function startStdioServer(
  server: McpServer,
  onShutdown?: () => Promise<void> | void,
): Promise<ActiveStdioHandle> {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  let closing = false;
  const close = async () => {
    if (closing) {
      return;
    }
    closing = true;
    await server.close();
    if (onShutdown) {
      await onShutdown();
    }
  };

  const handleSignal = () => {
    void close().finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);

  return { transport, close };
}

export interface LoopbackHttpServerOptions {
  /** Factory creating a fresh McpServer instance per stateless HTTP request. */
  createServer: () => McpServer;
  /** Must be a loopback host (127.0.0.1, localhost, or ::1). */
  host?: string;
  port?: number;
  /** Optional Bearer token enforced via constant-time comparison. */
  authToken?: string;
  /** Maximum JSON request body size in bytes (default 1 MiB). */
  maxBodyBytes?: number;
  /** Optional PEM certificate and private key. Supplying only one is rejected. */
  httpsCertPath?: string;
  httpsKeyPath?: string;
}

export interface ActiveLoopbackHttpHandle {
  server: http.Server | https.Server;
  host: string;
  port: number;
  close(): Promise<void>;
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload, "utf8"),
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  res.end(payload);
}

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function verifyBearerToken(req: IncomingMessage, expectedToken: string): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return false;
  }
  const provided = header.slice("Bearer ".length);
  const expectedBuf = Buffer.from(expectedToken, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("payload_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("invalid_json"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Starts an optional loopback-only MCP Streamable HTTP server for local clients.
 * Refuses to bind to non-loopback interfaces. Does NOT expose any public tunnel or cloud endpoint.
 */
export async function startLoopbackHttpServer(
  options: LoopbackHttpServerOptions,
): Promise<ActiveLoopbackHttpHandle> {
  const host = options.host ?? "127.0.0.1";
  if (!isLoopbackHost(host)) {
    throw new Error(
      `Refusing to bind MCP HTTP server to non-loopback host '${host}'. Only 127.0.0.1, localhost, or ::1 are allowed in Phase 2.`,
    );
  }
  const maxBodyBytes = options.maxBodyBytes ?? 1_048_576;

  if (Boolean(options.httpsCertPath) !== Boolean(options.httpsKeyPath)) {
    throw new Error("Both RELAY_HTTPS_CERT_PATH and RELAY_HTTPS_KEY_PATH are required for HTTPS");
  }

  const requestHandler = async (req: IncomingMessage, res: ServerResponse) => {
    const urlPath = (req.url ?? "/").split("?")[0];

    if (!isOriginAllowed(req.headers.origin)) {
      sendJson(res, 403, { error: "Cross-origin requests are forbidden" });
      return;
    }

    if (options.authToken && !verifyBearerToken(req, options.authToken)) {
      sendJson(res, 401, { error: "Unauthorized" });
      return;
    }

    if (urlPath !== "/mcp") {
      sendJson(res, 404, { error: "Not found" });
      return;
    }

    let parsedBody: unknown;
    if (req.method === "POST") {
      try {
        parsedBody = await readJsonBody(req, maxBodyBytes);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "payload_too_large") {
          sendJson(res, 413, { error: "Payload too large" });
          return;
        }
        sendJson(res, 400, { error: "Invalid JSON body" });
        return;
      }
    }

    const mcpServer = options.createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on("close", () => {
      void transport.close();
      void mcpServer.close();
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { error: "MCP request failed" });
      }
    }
  };

  let httpServer: http.Server | https.Server;
  if (options.httpsCertPath && options.httpsKeyPath) {
    let cert: Buffer;
    let key: Buffer;
    try {
      cert = fs.readFileSync(options.httpsCertPath);
      key = fs.readFileSync(options.httpsKeyPath);
    } catch (err) {
      throw new Error(
        `Unable to read the Relay HTTPS certificate or key: ${err instanceof Error ? err.message : "unknown error"}`,
        { cause: err },
      );
    }
    httpServer = https.createServer({ cert, key, minVersion: "TLSv1.2" }, requestHandler);
  } else {
    httpServer = http.createServer(requestHandler);
  }

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(options.port ?? 3100, host, () => {
      resolve();
    });
  });

  const address = httpServer.address();
  const boundPort = typeof address === "object" && address ? address.port : (options.port ?? 3100);

  return {
    server: httpServer,
    host,
    port: boundPort,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    },
  };
}
