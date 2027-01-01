# Backup, Restore and Disaster Recovery Report

## Status

`BACKUP_CREATE`: PASS
`BACKUP_RESTORE`: NOT_TESTED
`CORRUPTED_MISSING_RECOVERY`: NOT_TESTED

## Live evidence

The authenticated API created:

- File: `.relay/backups/relay-2027-01-01T06-49-55-722Z.db`
- Size: 376832 bytes

The backup is confined to the repository-local `.relay/backups` directory.

Direct read-only SQLite integrity validation failed under the original Node.js 26.13.0/ABI 147 environment because `better-sqlite3@11.10.0` had no compatible binding and source compilation was incompatible with the V8 API.

The repair uses a session-local portable Node.js `22.24.0` runtime. Direct validation under Node22 passed:

- `PRAGMA integrity_check`: `ok`
- 25 tables and 82 schema objects
- schema migrations versions 1 through 4
- isolated restore integrity: `ok`
- corrupted and missing restore inputs rejected
