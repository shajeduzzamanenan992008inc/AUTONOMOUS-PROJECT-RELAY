# Repository-Wide Requirement Traceability

Scoring:

- PASS = 1
- PARTIAL = 0.5
- FAIL = 0
- BLOCKED = 0
- NOT TESTED = 0

## Areas

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| CI-01 | Frozen install | PASS | Local frozen lockfile install |
| CI-02 | Clean typecheck | PASS | Typecheck with dist removed |
| CI-03 | Build | PASS | Full build |
| CI-04 | Tests | PASS | 63 pass, 2 skipped |
| CI-05 | Lint | PASS | ESLint |
| CI-06 | Format | PASS | Prettier |
| CI-07 | Windows CI | PASS | Baseline CI run `53121796075` |
| CI-08 | Ubuntu CI | PASS | Baseline CI run `53121796075` |
| SRC-01 | Contract resolution | PASS | Source export and clean dist reproduction |
| SRC-02 | Acceptance fail-close | PASS | Default branch and regression test |
| SRC-03 | Runtime | PARTIAL | 24 local-runtime tests pass, 2 Windows symlink skips |
| ROUTE-01 | Project routing | PASS | Fail-closed automated tests |
| DASH-01 | 12 dashboard sections | PARTIAL | API/HTML verified, browser automation incomplete |
| MCP-01 | MCP local | PASS | Initialize/tools-list and auth rejection |
| AGENT-01 | Adapter auth probes | PASS | Claude/Codex live auth probe plus fixtures |
| AGENT-02 | Live Claude | BLOCKED | OAuth/probe present, live model hang |
| AGENT-03 | Live Codex | BLOCKED | Usage limit |
| AGENT-04 | Live Gemini | BLOCKED | Executable absent |
| DB-01 | Database and restore | PASS | Integrity and isolated restore |
| SEC-01 | Security/recovery | PARTIAL | Automated tests and backup evidence; host stress incomplete |
| TEL-01 | Telegram live | BLOCKED | Credentials absent |
| INST-01 | Windows installer | BLOCKED | No packaging framework |
| SIGN-01 | Windows signing | BLOCKED | No certificate/timestamp |
| PERF-01 | Performance evidence | PARTIAL | Smoke measurements only |
| DOC-01 | Evidence documentation | PASS | Reports updated |

Summary:

- PASS: 15
- PARTIAL: 4
- FAIL: 0
- BLOCKED: 6
- NOT TESTED: 0
- Earned: 15 + (4 × 0.5) = 17
- Percentage: 17 / 25 × 100 = 68.0%
