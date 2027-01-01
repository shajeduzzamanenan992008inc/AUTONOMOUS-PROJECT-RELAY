# Ultimate Performance Report

## Smoke measurements

Single-run loopback measurements under the Node22 live environment:

- `/health`: approximately 1898 ms
- `/api/overview`: approximately 2213 ms
- MCP initialize: approximately 3128 ms

These are cold/single-request measurements, not benchmarks or SLO claims.

## Notes

No evidence-supported bottleneck required a speculative rewrite. Full load and concurrency
benchmarks remain NOT_TESTED.
