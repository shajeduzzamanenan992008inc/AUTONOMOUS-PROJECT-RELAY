# Immutable Records Audit

- Prompt envelopes use `INSERT`, never `INSERT OR REPLACE`.
- Repeated identical prompt ID/content is idempotent.
- Conflicting prompt version, hash, project, connection, agent, binding, task or execution is rejected.
- Prompt envelope updates are database-trigger blocked.
- Execution routing context uses `INSERT` and conflict identity validation.
- Execution routing context updates are database-trigger blocked.
- Migration 6 preserves legacy attempt history and adds delivery state/backoff fields.
