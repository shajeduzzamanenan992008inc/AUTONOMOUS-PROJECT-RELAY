# AUTONOMOUS-PROJECT-RELAY — Technical Decisions

> Status: DRAFT (v0.1.0) · Scope: Prompt 01
> Records **why** each technology was chosen, with the alternatives considered and the trade-off.
> No technology is selected "because it is popular" — each decision is justified against the product
> requirements (Windows desktop + local agent orchestration + MCP, no mandatory cloud API).
>
> **Implementation status note (D0):** this file records original design decisions, not the current
> implemented baseline. Decisions 1, 5, 6 and 12 (Electron, React/Vite, Electron notifications,
> tsup + electron-builder) are design-only and are not implemented. Decision 11 (npm) is superseded:
> the repository uses pnpm with `pnpm-lock.yaml` and `packageManager` in root `package.json`.
> Decision 3: the runtime uses Node's built-in `node:sqlite`; `better-sqlite3` is only referenced by
> the unwired secret-store helper. The current dashboard is vanilla HTML served by the loopback API,
> and the desktop surface is `apps/desktop/RelayDesktop.ps1` (Edge app mode). These conflicts are
> recorded, not silently resolved; see `docs/D0_BASELINE_STABILIZATION_REPORT.md`.

## Decision index

| # | Decision | Choice | Alternatives considered |
|---|---|---|---|
| 1 | Desktop shell | Electron + React + TS | Tauri, WPF/.NET, WinUI 3, Qt |
| 2 | Backend / runtime | Node.js + TypeScript | Go, Rust, C#/.NET, Python |
| 3 | Local persistence | SQLite (`better-sqlite3` / `node:sqlite`) | JSON files, IndexedDB, lowdb, Postgres |
| 4 | MCP | Official `@modelcontextprotocol/sdk` | Hand-rolled JSON-RPC, custom HTTP API |
| 5 | Web dashboard | React + TS (Vite) | Svelte, Vue, plain static |
| 6 | Desktop notifications | Electron `Notification` + `node-notifier` | Win32 toast via native module |
| 7 | ChatGPT integration | MCP tools (client-invoked), no autonomous conversation control | Claims of autonomous ChatGPT execution (REJECTED) |
| 8 | Remote dashboard access | Loopback default; token + TLS opt-in | Always-LAN (REJECTED), VPN-only |
| 9 | Agent spawning | Direct `spawn`, `shell:false` | Shell wrapper (REJECTED), OS job objects |
| 10 | Testing | Vitest (unit) + integration + e2e | Jest, Mocha, Playwright-only |
| 11 | Package manager | npm workspaces | pnpm, yarn |
| 12 | Build/bundle | tsup + electron-builder | webpack, esbuild alone, Vite build |

## 1. Desktop shell — Electron + React + TypeScript

**Chosen.** Electron is the most mature cross-platform Windows desktop + web-dashboard pairing, and it
lets the desktop app and dashboard **share the React + TypeScript renderer code** (one component
library, two surfaces). Node.js in the main process gives direct, seamless access to the same
`contracts` types used by the MCP server and runtime — no FFI boundary. Native module support
(`better-sqlite3`, `keytar`) is well-trodden on Windows x64.

**Alternatives considered:**
- **Tauri (Rust):** smaller binaries, better memory, but the Rust backend would duplicate the TS
  runtime (two runtimes, two contract layers) and complicate sharing the MCP server, which is
  TypeScript-native. Rejected — the dominant cost here is contract duplication, not binary size.
- **WPF/.NET:** excellent Windows-native feel, but a second language ecosystem and no shared web
  dashboard rendering with the React surface. Rejected.
- **WinUI 3:** modern, but weaker ecosystem for Node/MCP interop and more friction for the shared
  React dashboard. Rejected.
- **Qt:** heavier, C++-centric, poor fit for a TS/MCP-centric codebase. Rejected.

**Trade-off:** Electron is heavier on memory/disk than Tauri/WinUI. We accept that for a single
TypeScript runtime, shared contracts, and the fastest path to a coherent desktop + web product.

## 2. Backend / runtime — Node.js + TypeScript

**Chosen.** Node 22+ LTS on Windows is the natural runtime for an MCP server (the official MCP SDK is
TypeScript-first), for agent child-process supervision (`child_process.spawn`), and for sharing types
with desktop + dashboard. TypeScript `strict` gives the type-safe contracts the architecture requires.

**Alternatives:**
- **Go:** excellent concurrency + single binary, but no MCP SDK parity, and would force a second
  type system for the web/desktop clients. Rejected.
- **Rust:** best resource profile, but slowest to iterate and again a contract boundary problem with
  the TS clients. Rejected.
- **C#/.NET:** solid Windows story, but a separate ecosystem from the React dashboard and MCP SDK.
  Rejected.
- **Python:** convenient, but weaker typing for cross-boundary contracts and child-process supervision
  ergonomics vs Node. Rejected.

**Trade-off:** Node is not the most resource-lean, but it maximizes contract consistency and MCP
integration, which is the product's core differentiator.

## 3. Local persistence — SQLite

**Chosen.** SQLite (WAL) is embedded, zero-config, transactional, and ideal for task/workflow state
that must survive restarts. `better-sqlite3` (synchronous, fast, prebuilt Windows binaries) is the
primary driver; `node:sqlite` (built into Node 22+) is the fallback if native build issues arise.

**Alternatives:** JSON files (no transactions, corrupt-prone under concurrent writes — rejected);
IndexedDB (renderer-only, not usable by the runtime core — rejected); lowdb (no real DB semantics —
rejected); Postgres (overkill for a single-user local app — rejected).

**Trade-off:** SQLite requires a native module (`better-sqlite3`) that must be packaged for the
Windows x64 target. Mitigation: prebuilt binaries, or Node's built-in `node:sqlite` fallback, or
`sql.js` (WASM) as a last resort. No server dependency.

## 4. MCP — Official SDK

**Chosen.** `@modelcontextprotocol/sdk` implements the MCP spec (JSON-RPC 2.0, tools, stdio + HTTP/SSE
transports). Using it guarantees protocol compatibility with MCP clients (e.g. Claude Desktop / ChatGPT
connectors where supported) rather than hand-rolling JSON-RPC and risking spec drift.

**Alternatives:** hand-rolled JSON-RPC (rejected — spec-drift risk, no client compatibility); a custom
REST HTTP API (rejected — not an MCP integration, defeats the ChatGPT-MCP requirement).

**Trade-off:** adds a dependency and constrains the tool protocol to MCP's model, but that is exactly
what the product needs.

## 5. Web dashboard — React + TS (Vite)

**Chosen.** React + TypeScript so the dashboard shares the component library, types, and tooling with
the Electron renderer. Vite is the fast, modern dev/build tool for React.

**Alternatives:** Svelte (smaller, but a second component mental model — rejected); Vue (fine but no
advantage over React here and would not share the Electron renderer as naturally); plain static
(rejected — needs live task updates, so a reactive framework is warranted).

**Trade-off:** React bundle is larger than Svelte; the benefit is shared code with the desktop renderer.

## 6. Desktop notifications — Electron `Notification` + `node-notifier`

**Chosen.** The desktop main process uses Electron's `Notification` API for visual toasts. For the
headless runtime (when the desktop app is not the host) and for reliable Windows toasts,
`node-notifier` is the fallback. Completion sound uses Electron's `shell.beep()` or audio playback
with a volume control.

**Alternatives:** a native Win32 toast module (rejected — extra native build, no benefit over the
Electron API for this scope).

**Trade-off:** two notification backends (Electron + node-notifier) is slight duplication; acceptable
because the runtime must also notify when not hosted by the desktop app.

## 7. ChatGPT integration — MCP tools only, no autonomous conversation control

**Decision:** RELAY exposes MCP tools that a ChatGPT client **invokes**. RELAY does **not** claim to
create, open, resume, or autonomously drive ChatGPT conversations.

**Why:** The MCP spec is client-invoked. A server cannot instruct the client to begin a new
conversation. Claiming otherwise would be a false capability promise.

**Documented limitation:** RELAY can only interact with ChatGPT through a client that:
- supports MCP tool calling, **and**
- has RELAY's MCP server configured as a connector.

Where the ChatGPT platform or client does not support MCP, that integration path is simply
unavailable. The workflow can still operate locally (desktop app as console, agents running, state
persisted) and the user reviews results in the UI; ChatGPT re-engages only when a client connection
is active. This is the **only** truthful integration model and is reflected in `ARCHITECTURE.md` §8.

**No OpenAI dependency:** RELAY requires no OpenAI API key. The planning model (ChatGPT) runs in the
user's own client; RELAY orchestrates local agents. If an adapter (e.g. Codex) needs an API token for
its own operation, the user supplies it optionally via the credential store.

## 8. Remote dashboard access — loopback default, token + TLS opt-in

**Decision:** the dashboard binds to `127.0.0.1` by default. Remote (LAN/other) access is possible
only when the user explicitly configures `dashboard.bindHost` to a non-loopback address **and** TLS +
token auth are enabled. A warning is surfaced if remote binding is attempted without TLS.

**Why:** a local task orchestrator should not be reachable on the network by default; it holds the
ability to dispatch coding agents in authorized directories. Remote exposure is a deliberate,
audited opt-in.

**Trade-off:** remote monitoring requires TLS setup and token management, but the alternative
(always-on LAN) is an unacceptable security posture.

## 9. Agent spawning — direct `spawn`, `shell:false`

**Decision:** RELAY spawns coding-agent binaries directly with `shell:false`. It never runs a
command through `cmd.exe`/`sh`, never concatenates user or agent content into a command line, and
enforces an argument allowlist + working-directory scope.

**Why:** eliminating the shell removes the shell-injection class of vulnerabilities entirely. See
`SECURITY_MODEL.md` §4.

**Alternatives considered:** OS job objects for stronger process containment (rejected for initial
scope — added complexity; listed as a hardening option). Shell wrapper (rejected — injectable).

**Trade-off:** `shell:false` requires RELAY to construct exact argv arrays per adapter, which is more
work than a shell string but is the correct security posture.

## 10. Testing — Vitest (unit) + integration + e2e

**Chosen.** Vitest for fast unit tests (TS-native, Vite-compatible), plus integration tests that run
real adapters against temp directories, plus an MCP in-process client e2e test, plus manual Windows UI
tests.

**Alternatives:** Jest (heavier config with ESM/TS, slower — rejected); Mocha (no integrated
assertions/watch, more setup — rejected); Playwright-only (covers UI but not engine — insufficient).

**Trade-off:** Vitest is newer than Jest but integrates cleanly with the Vite/TS toolchain and is fast.

## 11. Package manager — npm workspaces

**Chosen.** npm (v10+, bundled with Node 22) with `"workspaces": ["packages/*"]` is the authoritative
package manager for this repository. It runs natively in the runtime environment without requiring an
external package manager binary, keeps a single `package-lock.json` lockfile, and hoists shared dev
tooling (`typescript`, `eslint`, `typescript-eslint`, `prettier`) once at the workspace root.

**Alternatives:** pnpm (not installed in the current runtime environment; previously planned in
Prompt 01 — superseded for consistency rather than maintaining two competing workspace configs);
yarn (no advantage over npm here — rejected).

**Trade-off:** npm workspaces use flatter hoisting than pnpm's strict store, so package manifests
should continue declaring their own runtime dependencies explicitly (e.g. `zod` in
`packages/contracts/package.json`) rather than relying on hoisted transitive packages.

## 12. Build / bundle — tsup + electron-builder

**Chosen.** `tsup` for fast library/CLI bundling (ESM + CJS, type declarations) across packages;
`electron-builder` (NSIS) for the Windows installer (`.exe`), code signing, and arch packaging.

**Alternatives:** webpack (heavier config — rejected); esbuild alone (no declaration emit — rejected);
Vite build (good for renderer, not ideal for the Node runtime packages — rejected as the sole bundler).

**Trade-off:** two build tools (tsup for Node packages, Vite for renderer, electron-builder for the
installer) — acceptable for a clear separation of concerns.

## 13. Open decisions / deferred

| Item | Status | Decision needed by |
|---|---|---|
| OS-level sandboxing (job objects / containers) | Deferred to hardening | Phase 8 |
| SQLite driver final (`better-sqlite3` vs `node:sqlite`) | Verify at Phase 1 | Phase 1 |
| Telegram library (`node-telegram-bot-api` vs raw fetch) | Verify at Phase 6 | Phase 6 |
| Code-signing certificate acquisition | External (needs purchase/org) | Phase 9 |
| MCP HTTP/SSE transport vs stdio only | Verify against target MCP client | Phase 3 |
| `custom` acceptance criterion semantics | Refine with adapter work | Phase 2 |
