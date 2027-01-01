import { z } from "zod";

export const zRoutingPolicy = z.enum(["exclusive", "manual_confirm"]);
export const zConnectionTransport = z.enum(["stdio", "loopback_http", "external_bridge"]);

export const zChatConnectionProfile = z.object({
  connectionId: z.string().regex(/^connection_[A-Za-z0-9-]+$/),
  name: z.string().trim().min(1).max(120),
  transport: zConnectionTransport,
  endpoint: z.string().trim().max(500).optional(),
  authMode: z.enum(["none", "bearer", "mcp_profile"]),
  enabled: z.boolean(),
  secretReference: z
    .string()
    .regex(/^env:[A-Z0-9_]+$/)
    .optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  createdBy: z.string().trim().min(1).max(120),
});

export const zProjectAgentBinding = z.object({
  bindingId: z.string().regex(/^binding_[A-Za-z0-9-]+$/),
  projectId: z.string().regex(/^project_[A-Za-z0-9-]+$/),
  chatConnectionId: z.string().regex(/^connection_[A-Za-z0-9-]+$/),
  agentId: z.string().regex(/^agent_[A-Za-z0-9-]+$/),
  routingPolicy: zRoutingPolicy,
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  createdBy: z.string().trim().min(1).max(120),
});

export const zPromptEnvelope = z.object({
  promptId: z.string().regex(/^prompt_[A-Za-z0-9-]+$/),
  promptVersion: z.string().regex(/^[A-Za-z0-9.-]+$/),
  contentHash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  projectId: z.string().regex(/^project_[A-Za-z0-9-]+$/),
  chatConnectionId: z.string().regex(/^connection_[A-Za-z0-9-]+$/),
  agentId: z.string().regex(/^agent_[A-Za-z0-9-]+$/),
  bindingId: z.string().regex(/^binding_[A-Za-z0-9-]+$/),
  taskId: z.string().regex(/^task_[A-Za-z0-9-]+$/),
  executionId: z.string().regex(/^execution_[A-Za-z0-9-]+$/),
  receivedAt: z.string().datetime(),
});

export const zExecutionRoutingTuple = z.object({
  executionId: z.string().regex(/^execution_[A-Za-z0-9-]+$/),
  taskId: z.string().regex(/^task_[A-Za-z0-9-]+$/),
  projectId: z.string().regex(/^project_[A-Za-z0-9-]+$/),
  chatConnectionId: z.string().regex(/^connection_[A-Za-z0-9-]+$/),
  bindingId: z.string().regex(/^binding_[A-Za-z0-9-]+$/),
  agentId: z.string().regex(/^agent_[A-Za-z0-9-]+$/),
  routingPolicy: zRoutingPolicy,
  promptId: z.string().regex(/^prompt_[A-Za-z0-9-]+$/),
  promptVersion: z.string().regex(/^[A-Za-z0-9.-]+$/),
  workingDir: z.string().min(1).max(4096),
  createdAt: z.string().datetime(),
});
