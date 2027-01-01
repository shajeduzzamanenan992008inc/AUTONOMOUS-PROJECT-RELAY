# Master Requirement Traceability

| ID | Requirement | Status | Implementation/Evidence |
| --- | --- | --- | --- |
| ARCH-01 | Bridge-only responsibility boundary | VERIFIED | Master architecture and no planning brain added |
| CON-01 | Shared strict contracts | VERIFIED | `@relay/contracts`, Zod schemas and tests |
| RUN-01 | Windows local runtime | TESTED | Local runtime suite |
| SEC-01 | Project authorization | VERIFIED | Project realpath and policy tests |
| SEC-02 | Fail-closed routing | VERIFIED | Routing service and MCP/pipeline tests |
| MCP-01 | Canonical nine tools | VERIFIED | MCP registry and lifecycle tests |
| MCP-02 | External ChatGPT connection | BLOCKED | External bridge and credentials required |
| AGT-01 | Claude/Codex/Gemini adapters | TESTED | Controlled fixtures; real CLIs unavailable |
| AGT-02 | Custom agent interface | IMPLEMENTED | Adapter interface in `@relay/agent-adapters` |
| DSP-01 | Pre-dispatch pipeline enforcement | VERIFIED | Pipeline routing check before spawn |
| PROM-01 | Prompt delivery provenance | IMPLEMENTED | Prompt envelope/delivery tables and MCP record |
| DASH-01 | Twelve dashboard sections | IMPLEMENTED | 12-navigation dashboard UI |
| NOT-01 | Independent notification channels | TESTED | Notification suite |
| NOT-02 | Telegram live delivery | BLOCKED | Credential unavailable |
| REC-01 | Recovery and bounded retry | TESTED | Local-runtime recovery suite |
| DESK-01 | Windows launcher | TESTED | Live launcher smoke |
| REL-01 | Windows installer | BLOCKED | Installer toolchain/package build not yet verified |
| QA-01 | Build/test/lint/format | VERIFIED | Full suite and live smoke |
