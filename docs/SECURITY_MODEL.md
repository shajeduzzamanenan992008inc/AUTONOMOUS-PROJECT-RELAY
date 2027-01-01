# AUTONOMOUS-PROJECT-RELAY — Security Model

> Status: DRAFT (v0.1.0) · Scope: Prompt 01
> This is the security design baseline. It is a **design document**, not a certification.
> Nothing here is claimed as "verified secure" until the hardening phase and external review run.
>
> **D0 implementation-status note:** several items below describe design intent, not the current
> baseline. The Electron folder dialog (§3), keytar Credential Manager storage (§6), `DASHBOARD_BIND`
> remote mode and TLS (§7), and Electron notifications are not implemented. Current baseline: project
> authorization uses the loopback dashboard form; the only production secret in use is
> `RELAY_TELEGRAM_BOT_TOKEN`, read from the environment only; `windows-sqlite-secret-store.ts` is
> unwired, and its insecure XOR file fallback was removed in D0; DPAPI/Credential Manager is not
> verified; non-loopback dashboard binding is always refused. See the D0 reports in `docs/`.

## 1. Security principles

1. **Deny by default.** Every path, command, environment variable, and agent is unauthorized until
   explicitly granted. There is no "allow all" mode.
2. **Least privilege.** The runtime process runs as the invoking user; it never requests elevation
   for normal operations. Agent child processes inherit only the authorized project directory as
   their working directory and an explicitly enumerated environment.
3. **Explicit project authorization.** Only directories the user has explicitly authorized (via a
   consent-gated add flow, realpath-resolved and stored in an allowlist) are eligible for task
   dispatch. No path outside the allowlist is ever used as an agent working directory.
4. **Evidence integrity.** Task completion is gated on evidence; evidence artifacts are content-hashed
   and recorded in the audit log so results cannot be silently altered after the fact.
5. **Secrets out of source control.** No credential is ever hardcoded, committed, or stored in
   plaintext in the DB. Secrets live in the OS credential store.
6. **User approval for high-risk actions.** Destructive operations (delete, reset, overwrite, push,
   force-push) require explicit authorization and a consent dialog. RELAY never performs them
   automatically.
7. **Untrusted content is data, not instructions.** Repository files and agent output are attacker-
   influenced and must be treated as untrusted data. They are never re-injected into a prompt or
   command without sanitization.
8. **Defense in depth.** Authorization (can the user do this?), permission (is this path/command
   allowed?), and validation (is this input well-formed?) are enforced at multiple layers.

## 2. Trust boundaries

```text
[Trusted]  User, Desktop App, Dashboard (authenticated), RELAY internal components
[Untrusted] Project directory contents, agent stdout/stderr, repository files, MCP client payloads
[Boundary]  MCP tool input validation · Project Authorization · Command Execution Policy ·
            Evidence sanitization · API auth
```

- **Inbound:** MCP client payloads and dashboard requests cross the API boundary and are validated
  against JSON Schemas and the authorization model before any effect.
- **Outbound/execution:** the Command Execution Policy mediates every child-process invocation.
- **Agent output:** crosses the evidence boundary; it is captured to capped, sanitized files and is
  **never** executed or concatenated into a command line.

## 3. Project-directory authorization

- The allowlist is stored in SQLite (`projects` table): `id`, `realpath`, `display_name`,
  `authorized_at`, `consent_hash`, `status`, `last_accessed`.
- **Add flow:** user picks a folder (Electron dialog, not a text input) → RELAY resolves `realpath`
  → computes a consent hash → shows a consent dialog describing exactly what will be authorized →
  on confirmation, stores the entry. No path is auto-authorized.
- **Path safety checks on add:** reject if not an absolute path, if realpath resolution fails, if the
  path is a system/root directory, or if it resolves inside `runtime/` or the RELAY install dir.
- **At task time:** the target working directory must be in the allowlist (`status = active`) and
  must be a real path. A path that was authorized as `C:\a` cannot silently reach `C:\a\..\..\`.
- **Symlink policy:** realpath resolution collapses symlinks at add time; at execution time the
  engine re-resolves and verifies the working directory's realpath is still within an authorized
  realpath. This prevents symlink-based escape.

## 4. Command Execution Policy

- RELAY does not offer a generic "run any command" API. All process execution goes through the
  policy, which enforces an **allowlist of command templates** derived from the agent adapter registry
  plus user-approved entries.
- Each allowlisted entry: `{ id, binaryPath, allowedArgsPattern (glob or regex), workingDirScope,
  envAllowlist, timeoutMs, riskLevel }`.
- **Denials (always):** shell metacharacters (`;`, `&&`, `||`, `|`, `>`, `<`, backtick, `$(`),
  argument injection via `--`, absolute paths outside scope, `cd`-based traversal, `..` segments.
- **Shell usage:** RELAY spawns the agent binary directly (no `cmd.exe`/`sh` wrapper) so there is no
  shell to inject into. `shell: false` always.
- **Environment:** child inherits only an explicit allowlist of env vars (PATH with the agent dir,
  `HOME`, `USERPROFILE`, `TEMP`, plus user-configured vars). Secret env vars are injected per
  approved policy entry and never logged.
- **Risk levels:** `read`, `write`, `destructive`, `push`. `destructive` and `push` require an
  explicit per-task approval (consent dialog / dashboard auth scope) in addition to being allowlisted.

## 5. Prompt-injection protection

The system must not let repository content or agent output hijack the planner or the agent.

- **Source classification:** any content read from the project directory or produced by an agent is
  classified `untrusted`. Only RELAY-authored configuration (adapter definitions, policy, contracts)
  is `trusted`.
- **Sanitization on every untrusted read:** strip/escape control characters and ANSI escapes; remove
  zero-width and bidi override characters; cap line length and total size; reject NUL bytes; collapse
  excessive whitespace. Apply before content enters a prompt, a log viewer, or a report.
- **No prompt re-injection:** raw agent output is never concatenated into a subsequent agent prompt
  or command line. If a correction task needs context, it references artifact IDs and the engine
  re-sanitizes at read time; the adapter never embeds prior output verbatim into a new invocation.
- **Detection, not just sanitization:** the guard flags suspicious markers (instruction-like text,
  "ignore previous instructions", tool-call lookalikes, credential patterns) in the audit log and in
  the task event stream so a human can review. It does not silently trust them.

## 6. Secret management

- **Storage:** Design intent is Windows Credential Manager via `keytar`, with no secret in DB, config
  file, logs, or git. D0 baseline: secret storage is not wired; the only secret in use is
  `RELAY_TELEGRAM_BOT_TOKEN`, read from the process environment. DPAPI has not been verified.
- **Allowed secret types:** Telegram bot token, optional provider API tokens for adapters that need
  them (e.g. an OpenAI key for Codex when the user chooses to supply one), remote dashboard auth token.
- **Access:** secrets are retrieved only by the component that needs them, on demand, via an
  interface that never logs the value. Secret values are redacted if they ever appear in a log line
  (regex-based redaction at the log sink).
- **Rotation & revocation:** settings UI exposes "rotate token" which deletes and re-prompts; no
  token is ever displayed back after entry.
- **CI/secret scanning:** `gitleaks`-style check and a project-local scan for `api[_-]?key`,
  `token`, `secret`, `BEGIN ... PRIVATE KEY` patterns in tracked files; fail on match.

## 7. Communication security

| Channel | Mechanism | Default | Notes |
|---|---|---|---|
| Internal (runtime ↔ MCP server ↔ desktop) | Loopback HTTP + per-session bearer token, or in-process | Loopback | Never bound to `0.0.0.0`. |
| Web Dashboard | HTTP on `127.0.0.1`; token auth for writes | Loopback | Remote access only with explicit config + TLS + token auth. |
| Telegram → runtime | Outbound HTTPS (Bot API) | Off until configured | Token via credential store. |
| Agent child processes | `spawn` with `shell:false`, inherited pipe handles | — | Stdout/stderr captured to capped files. |

- The dashboard server never binds to a non-loopback interface unless `DASHBOARD_BIND` is explicitly
  set to a LAN/remote address **and** TLS + token auth are configured. A warning is surfaced if remote
  binding is attempted without TLS.
- All internal API calls require a bearer token minted at runtime startup or in-process reference;
  tokens are per-session and never persisted.

## 8. Audit logging

- Append-only `audit_log` table. Every sensitive action is recorded: project add/authorize, task
  submit/correction/approve, process spawn, command policy denial, high-risk approval, secret
  set/rotate, remote-access config change, restart/recovery events.
- Audit entries include: actor (user/session/MCP client), action, target, timestamp (UTC), outcome,
  and a content hash of any evidence artifact referenced.
- The audit log is **not** editable from the app; it is exportable for review and is the basis for
  the security review.

## 9. High-risk operations require approval

RELAY never automatically performs: delete files/directories, `git reset --hard`, `git clean`,
force-push, overwrite of user files, database resets, or installing dependencies into a user project
beyond what the agent's own sanctioned workflow does. Each such operation requires an explicit
approval with the operation, scope, and risk level shown. Approvals are recorded in the audit log
and are per-task, not global.

## 10. Threat model (summary)

| Threat | Vector | Mitigation |
|---|---|---|
| Malicious repo file hijacks agent | Prompt injection via `CLAUDE.md`, `AGENTS.md`, README | Untrusted-content guard §5; never auto-exec; sanitize before any prompt. |
| Agent output injection | Crafted stdout with escape/instruction text | Sanitization §5; cap size; evidence as data. |
| Path traversal / symlink escape | `../`, symlink to outside | realpath allowlist + re-resolution §3. |
| Shell injection | `;`, `&&`, `` ` ``, `$()` | `shell:false`, metachar deny, arg allowlist §4. |
| Secret exfiltration | Credential in log, env leak | Credential store §6; env allowlist; redaction. |
| Unauthorized remote access | Dashboard on LAN without auth | Loopback default; TLS + token for remote §7. |
| Credential in git | Hardcoded token | Secret scanning §6; never commit secrets. |
| Unbounded resource use | Huge logs, runaway agent | Output caps, wall-clock timeout, heartbeat §4. |
| Malicious MCP payload | Oversized/typed-invalid tool input | JSON Schema validation + size caps at boundary. |

## 11. What is explicitly NOT claimed

- This document is not a certification, penetration-test result, or production-readiness sign-off.
- RELAY does not sandbox the agent child process at the OS level (no container/job-object isolation)
  in the initial design; it relies on least-privilege + policy + supervision. OS-level sandboxing is
  listed as a future hardening option in `TECHNICAL_DECISIONS.md`.
- Because the coding agent runs with the user's own privileges in an authorized directory, RELAY
  cannot guarantee containment against a fully compromised agent binary; it limits blast radius and
  requires explicit approval for destructive actions.

## 12. Security review gate

Before any release, an external or independent review pass must cover: policy bypass attempts,
path/command injection fuzz, prompt-injection guard effectiveness, secret-handling audit, and
remote-access auth verification. Results are recorded; open findings gate release.

## 13. Phase 1 implementation status (verified on Linux, Node 22.24.0)

- **Implemented & unit-tested:** explicit consent-gated project registration, canonical `realpath` + `path.relative()` containment, traversal/NUL/sibling-prefix/symlink-escape rejection, runtime-dir & system-dir blocking, deny-by-default `CommandExecutionPolicy` (`shell: false`, shell-wrapper refusal, metacharacter/`--`/`cd`/`..` denial, env allowlist + secret-name filtering, `destructive`/`push` approval gating), untrusted output sanitization + secret redaction + injection marker flagging, append-only `audit_events`, and safe restart recovery that escalates interrupted high-risk tasks without auto-retry.
- **Not yet implemented / untested:** Windows 10/11 NTFS junction and process-tree termination testing, OS credential store (`keytar`), remote dashboard TLS/auth, MCP boundary validation runtime, and OS-level process sandboxing.
