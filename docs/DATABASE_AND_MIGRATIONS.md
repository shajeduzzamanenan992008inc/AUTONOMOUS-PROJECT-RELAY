# Database and Migrations

SQLite migrations are sequential and transactional. Runtime startup checks integrity and
foreign-key violations. Schema v4 adds connection profiles, bindings, prompt envelopes,
delivery attempts, execution routing contexts, app settings and agent configuration metadata.

Database backups are created only under `.relay/backups` and live databases are not committed
to source control.
