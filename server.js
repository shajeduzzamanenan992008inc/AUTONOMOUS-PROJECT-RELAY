/**
 * Development preview & repository inspector server ONLY.
 * This is NOT the production AUTONOMOUS-PROJECT-RELAY Local Runtime, NOT an MCP Server,
 * and NOT the future Windows Desktop App or Web Dashboard.
 */
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.RELAY_PREVIEW_HOST || "127.0.0.1";

const SCHEMAS_DIR = path.join(__dirname, "packages", "contracts", "src", "schemas");
const DOCS_DIR = path.join(__dirname, "docs");
const README_PATH = path.join(__dirname, "README.md");
const PUBLIC_DIR = path.join(__dirname, "public");
const CONTRACTS_DIST_PATH = path.join(__dirname, "packages", "contracts", "dist", "index.js");

let contractsModule = null;
try {
  contractsModule = await import(CONTRACTS_DIST_PATH);
} catch (err) {
  console.warn("[relay-preview] Failed to load @relay/contracts:", err?.message ?? err);
  contractsModule = null;
}

const VALIDATOR_SCHEMAS = new Set([
  "zNewTask",
  "zTask",
  "zTaskResult",
  "zAcceptanceCriterion",
  "zTaskStatus",
  "zTaskMode",
  "zTaskRiskLevel",
  "zAuthorizedProject",
  "zAgentInfo",
  "zWorkflow",
  "zExecutionEvent",
  "zAuditEvent",
  "zApprovalRequest",
]);

async function listSchemaFiles() {
  const entries = await fs.readdir(SCHEMAS_DIR);
  return entries.filter((name) => name.endsWith(".json")).sort();
}

async function listDocFiles() {
  const entries = await fs.readdir(DOCS_DIR);
  return ["README.md", ...entries.filter((name) => name.endsWith(".md")).sort()];
}

const app = express();
app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'",
  );
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

app.use(express.json({ limit: "256kb" }));

app.get("/api/info", async (_req, res) => {
  try {
    const [schemas, docs] = await Promise.all([listSchemaFiles(), listDocFiles()]);
    const validators = contractsModule
      ? [...VALIDATOR_SCHEMAS].filter(
          (name) => typeof contractsModule[name]?.safeParse === "function",
        )
      : [];
    const mcpToolCount =
      contractsModule && Array.isArray(contractsModule.MCP_TOOL_NAMES)
        ? contractsModule.MCP_TOOL_NAMES.length
        : 0;
    res.json({
      name: "AUTONOMOUS-PROJECT-RELAY",
      surface: "development_preview_inspector",
      targetPlatform: "Windows Desktop Application + Web Dashboard (NOT Android/iOS)",
      phase: "Phase 1.1 — Hardened Local Runtime Core & Shared Contracts",
      contractsVersion: contractsModule?.CONTRACTS_VERSION ?? "0.1.0",
      contractsLoaded: Boolean(contractsModule),
      mcpToolCount,
      schemas,
      docs,
      validators,
    });
  } catch (err) {
    console.error("[relay-preview] Failed to read repository info:", err?.message ?? err);
    res.status(500).json({ error: "Failed to read repository metadata" });
  }
});

app.get("/api/mcp-tools", (_req, res) => {
  if (!contractsModule || typeof contractsModule.getMcpToolMetadataList !== "function") {
    return res.status(503).json({
      error: "Compiled @relay/contracts module not found. Run npm run build first.",
    });
  }
  return res.json({
    version: contractsModule.CONTRACTS_VERSION ?? "0.1.0",
    operationalServerImplemented: false,
    tools: contractsModule.getMcpToolMetadataList(),
  });
});

app.get("/api/schemas", async (_req, res) => {
  try {
    const files = await listSchemaFiles();
    const items = await Promise.all(
      files.map(async (file) => {
        const raw = await fs.readFile(path.join(SCHEMAS_DIR, file), "utf-8");
        const parsed = JSON.parse(raw);
        return {
          file,
          title: parsed.title ?? file.replace(/\.json$/, ""),
          required: Array.isArray(parsed.required) ? parsed.required : [],
        };
      }),
    );
    res.json(items);
  } catch (err) {
    console.error("[relay-preview] Failed to list schemas:", err?.message ?? err);
    res.status(500).json({ error: "Failed to list schemas" });
  }
});

app.get("/api/schemas/:name", async (req, res) => {
  try {
    const files = await listSchemaFiles();
    const requested = req.params.name;
    if (!files.includes(requested)) {
      return res.status(404).json({ error: "Schema not found" });
    }
    const raw = await fs.readFile(path.join(SCHEMAS_DIR, requested), "utf-8");
    return res.type("application/json").send(raw);
  } catch (err) {
    console.error("[relay-preview] Failed to read schema:", err?.message ?? err);
    return res.status(500).json({ error: "Failed to read schema" });
  }
});

app.get("/api/docs", async (_req, res) => {
  try {
    const docs = await listDocFiles();
    res.json(docs);
  } catch (err) {
    console.error("[relay-preview] Failed to list docs:", err?.message ?? err);
    res.status(500).json({ error: "Failed to list documentation" });
  }
});

app.get("/api/docs/:name", async (req, res) => {
  try {
    const docs = await listDocFiles();
    const requested = req.params.name;
    if (!docs.includes(requested)) {
      return res.status(404).json({ error: "Document not found" });
    }
    const filePath = requested === "README.md" ? README_PATH : path.join(DOCS_DIR, requested);
    const content = await fs.readFile(filePath, "utf-8");
    return res.json({ name: requested, content });
  } catch (err) {
    console.error("[relay-preview] Failed to read doc:", err?.message ?? err);
    return res.status(500).json({ error: "Failed to read document" });
  }
});

app.post("/api/validate", (req, res) => {
  if (!contractsModule) {
    return res.status(503).json({
      error: "Compiled @relay/contracts module not found. Run npm run build first.",
    });
  }
  const body = req.body;
  if (!body || typeof body !== "object" || typeof body.schema !== "string") {
    return res.status(400).json({ error: "Request must include a string 'schema' and 'payload'." });
  }
  const schemaName = body.schema;
  if (!VALIDATOR_SCHEMAS.has(schemaName)) {
    return res.status(400).json({ error: "Unsupported schema." });
  }
  const schema = contractsModule[schemaName];
  if (!schema || typeof schema.safeParse !== "function") {
    return res.status(500).json({ error: "Requested schema is unavailable." });
  }
  const result = schema.safeParse(body.payload);
  if (result.success) {
    return res.json({ valid: true, data: result.data });
  }
  return res.json({
    valid: false,
    issues: result.error?.issues ?? [],
  });
});

app.use(express.static(PUBLIC_DIR));

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API endpoint not found" });
  }
  return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

// Safe centralized error handler: handles malformed JSON / oversized payloads without exposing stack traces.
app.use((err, _req, res, _next) => {
  void _next;
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload exceeds 256kb limit." });
  }
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ error: "Malformed JSON request body." });
  }
  console.error("[relay-preview] Unexpected request error:", err?.message ?? err);
  return res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, HOST, () => {
  console.log(`AUTONOMOUS-PROJECT-RELAY dev preview inspector listening on http://${HOST}:${PORT}`);
});
