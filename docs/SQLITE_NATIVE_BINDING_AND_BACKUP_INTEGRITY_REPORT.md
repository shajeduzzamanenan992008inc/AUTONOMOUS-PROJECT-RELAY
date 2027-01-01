# SQLite Native Binding and Backup Integrity Report

## Status

`PASS` for direct SQLite opening, integrity check, restore, corruption rejection and missing-file rejection.

## Root cause

- Starting runtime: Node.js `26.13.0`, ABI `147`
- Dependency: `better-sqlite3@11.10.0`
- ABI 147 had no prebuilt binding and source compilation failed against changed V8 APIs.
- Installed Visual Studio/MSVC and Python were usable, but Node26 was not a compatible rebuild target for this dependency release.

## Safe fix

- A portable Node.js `22.24.0` runtime was used from session-local storage.
- Node22 ABI is `127`.
- No global Node installation was changed.
- Existing `better-sqlite3@11.10.0` and lockfile resolution were retained.
- pnpm build allowlists were limited to `better-sqlite3` and `keytar`.

## Evidence

- Binding loaded successfully under Node22.
- Live backup: `relay-2027-01-01T08-19-56-034Z.db`
- Live backup size: `380928` bytes
- `PRAGMA integrity_check`: `ok`
- Schema objects: `82`
- Tables: `25`
- Schema migrations: versions `1` through `4`
- Isolated restore: `PRAGMA integrity_check` returned `ok`
- Restored table count: `25`
- Corrupted backup: rejected as `file is not a database`
- Missing backup: rejected as `unable to open database file`
- Interrupted/truncated restore: rejected as `database disk image is malformed`
- Original repository database remained untouched.
