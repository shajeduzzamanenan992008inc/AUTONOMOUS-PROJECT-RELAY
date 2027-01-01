# Immutable Execution Records Audit

## Fixed

- `prompt_envelopes` no longer use `INSERT OR REPLACE`.
- Repeating the same prompt ID with identical identity is idempotent.
- Same ID with changed content, version, project, connection, agent, binding, task or execution is rejected.
- Database trigger prevents prompt envelope updates.
- `execution_routing_context` no longer uses `INSERT OR REPLACE`.
- Existing execution context identity must match or the operation is rejected.
- Database trigger prevents execution routing context updates.
- Migration 5 recreates delivery attempts with lifecycle states and acknowledgment evidence.

## Compatibility

Migration 5 is forward-only and copies legacy delivery attempts. No migration history was rewritten.
