# HTTPS এবং Local-First Security Acceptance Report

তারিখ: 2027-01-01
Repository HEAD: `a98e0ad2d2633bd1d09ad574831b5166f3f77012`
Branch: `main`

## 1. Repository status

- Working tree: implementation changes present; commit/push করা হয়নি।
- Node runtime: `v26.13.0`; repository declared Node `>=22 <23`, তাই engine warning রয়ে গেছে।
- pnpm: `12.31.0`

## 2. Architecture findings

Relay local-first architecture preserved. Core database, API, MCP, project routing, agent process
supervision এবং Dashboard remain local. No cloud hosting dependency added.

## 3. Network connection inventory

| Connection | Protocol | Authentication | Encryption | Exposure | Status |
|---|---|---|---|---|---|
| ChatGPT–Relay MCP | stdio or loopback HTTP/optional HTTPS | Bearer for HTTP; stdio OS process boundary | HTTPS when PEM pair configured; stdio exempt | Loopback or local process | IMPLEMENTED BUT NOT VERIFIED |
| Dashboard–Local API | HTTP/optional HTTPS | Bearer token; loopback origin check | HTTPS/TLSv1.2 when PEM pair configured | 127.0.0.1 by default | IMPLEMENTED BUT NOT VERIFIED |
| Telegram API | HTTPS | Bot token | Node TLS validation; no verification disable | Outbound internet | VERIFIED FROM SOURCE |
| External AI provider APIs | HTTPS/CLI-native | Provider credentials | TLS/native CLI | Outbound or local CLI | PARTIALLY VERIFIED |
| Codex/Claude/Gemini CLI | stdio/process supervisor | Local process authorization | Local OS boundary | Local | VERIFIED |
| SQLite | better-sqlite3/local file | OS filesystem permissions | Local storage protection | Local | VERIFIED |
| In-process | TypeScript calls/events | Trusted module boundary | In-process | Local | VERIFIED |

## 4. HTTPS implementation

`RELAY_HTTPS_CERT_PATH` এবং `RELAY_HTTPS_KEY_PATH` optional PEM configuration যোগ করা হয়েছে।
উভয়ই না থাকলে existing loopback HTTP fallback preserved। একটি মাত্র দেওয়া হলে startup fail করবে।
Unreadable PEM pair হলে startup fail করবে। HTTPS server TLS minimum `TLSv1.2` use করে।
Certificate validation disable করার option যোগ করা হয়নি।

Live certificate handshake ও certificate-expiry test host-এ compatible OpenSSL/certificate fixture absent,
তাই এটি NOT VERIFIED.

## 5. Authentication and authorization

Dashboard/MCP Bearer auth remains. Cross-origin browser requests rejected. Non-loopback binding rejected.
Existing project routing, binding, process isolation and fail-closed behavior remain unchanged.

## 6. Public exposure

Dashboard/MCP create server refuses 0.0.0.0 and binds loopback. Development preview also remains loopback
by default. No public tunnel or hosted relay added.

## 7. Telegram

Telegram API calls use HTTPS. Bot credential store integration exists with keytar/Windows Credential
Manager; env fallback remains for compatibility. Live Telegram credentials and live delivery were not
available in this session.

## 8. Environment variables

`RELAY_HTTPS_CERT_PATH` এবং `RELAY_HTTPS_KEY_PATH` added for optional TLS.
Existing variables retain documented behavior. Telegram remains compatibility-env configurable but Dashboard
credential API and secure store are already implemented; mandatory `.env` Telegram configuration is not
required.

## 9. Tests and verification

- `pnpm run typecheck`: PASSED
- `pnpm run build`: PASSED
- `pnpm run test`: PASSED
- `pnpm run lint`: PASSED
- `pnpm run format:check`: PASSED
- MCP targeted tests: 4 passed
- Autonomy targeted tests: 9 passed
- Local Runtime tests: 27 passed, 2 symlink tests skipped due host privilege
- Contracts tests: 20 passed
- Agent adapter tests: 6 passed

The Autonomy suite was run twice during verification: one Vitest-incompatible `--runInBand` attempt failed
due unsupported option, then the repository-native command passed all 9 tests.

## 10. Remaining blockers

- Live trusted PEM certificate unavailable on host.
- Live HTTPS browser/API handshake not verified.
- Live ChatGPT remote MCP bridge not configured.
- Telegram live delivery not run without explicit credentials.
- Real Claude/Codex/Gemini binaries not present or live provider credentials not authorized.
- Node engine mismatch warning on Node v26 versus declared Node 22 range.

## 11. Changed files

- `.env.example`
- `README.md`
- `apps/dashboard/src/cli.ts`
- `apps/mcp-server/src/cli.ts`
- `apps/mcp-server/src/config.ts`
- `apps/mcp-server/src/transports.ts`
- `apps/mcp-server/tests/mcp-server.test.ts`
- `packages/autonomy/src/api-server.ts`
- `packages/autonomy/tests/autonomy.test.ts`
- `docs/HTTPS_TLS_CONFIGURATION.md`

## 12. Commit and push

NOT PERFORMED. No commit or push was requested or authorized.
