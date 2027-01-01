# Security and Recovery Audit

## Verified

- Loopback-only MCP/dashboard binding
- Bearer authentication and origin checks
- Fail-closed routing
- Direct executable launch without shell
- Project authorization and command policy
- SQLite integrity and foreign-key startup checks
- Audit event and evidence provenance
- Secret redaction in MCP/notification paths
- Corrupted, missing and truncated restore rejection

## Remaining

- Public HTTPS deployment authorization
- Live Telegram credentials
- Full TOCTOU stress testing
- Windows native process cleanup under real crash conditions
- Installer signing and upgrade provenance
