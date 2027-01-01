# Prompt Delivery Integrity Audit

## Fixed

- Initial authorized delivery state is now `pending`, never `delivered`.
- Delivery lifecycle supports `pending -> dispatching -> delivered/failed`.
- Retry creates a new attempt with a unique idempotency key and bounded attempt count.
- Concurrent retry detects an existing `dispatching` attempt.
- Pipeline dispatch marks `dispatching` immediately before adapter execution.
- Pipeline marks `delivered` only for a successful completed adapter report.
- Failed, timed-out or blocked adapter reports remain `failed`.
- Delivery acknowledgments persist acknowledgment ID/hash and timestamps.
- Retry rejects missing transport dispatcher and sanitized failure details are stored.

## Regression evidence

Local-runtime suite: 26 tests passed, 2 skipped.

Coverage includes immutable/pending/dispatching/delivered lifecycle, identical idempotent envelope,
conflicting envelope identity, failed retry, retry limit and concurrent retry guard.

## 2027-01-03 update

- Migration 6 adds `queued`, `retry_wait`, `cancelled`, and `backoff_until_at`.
- Initial authorized deliveries are now `queued`.
- Startup recovery converts interrupted `dispatching` attempts to `failed` with an
  "acknowledgement unknown" sanitized error.
- Regression suite: 27 local-runtime tests passed, 2 skipped.
