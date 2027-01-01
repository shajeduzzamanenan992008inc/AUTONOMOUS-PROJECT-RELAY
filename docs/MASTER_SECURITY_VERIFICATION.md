# Master Security Verification

## Verified Controls

- Loopback-only dashboard and MCP HTTP defaults.
- Bearer authentication and loopback Origin validation.
- Realpath project authorization, traversal and UNC/device-path checks.
- Shell-free process launch and executable validation.
- Evidence content hashing and cross-project evidence checks.
- Fail-closed missing/disabled/ambiguous binding behavior.
- Pipeline re-validation immediately before adapter dispatch.
- Secrets excluded from SQLite routing/profile records and application logs.
- Notification channel independence and duplicate delivery keys.
- Backup writes confined to `.relay/backups` and never overwrite an arbitrary path.

## Remaining External/Host Verification

- Live DPAPI/Credential Manager storage.
- Live Windows toast and sound playback.
- Live Telegram delivery.
- Live external agent CLIs.
- Live ChatGPT cloud MCP bridge.
- External signed Windows installer and clean upgrade/uninstall.
