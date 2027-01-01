# Recovery and Backup

Startup recovery reconciles interrupted sessions and never auto-completes evidence. Retries are
bounded and duplicate execution claims are rejected. Use the `/api/system/backup` endpoint to
create a SQLite snapshot under the repository-local `.relay/backups` directory.
