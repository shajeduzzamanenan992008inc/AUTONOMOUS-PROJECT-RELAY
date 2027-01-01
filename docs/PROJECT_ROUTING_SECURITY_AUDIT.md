# Project Routing Security Audit

## Verified

- Project/connection/agent/binding identity preserved.
- Task/execution/prompt/prompt-version identity retained.
- Dispatch revalidates project, connection, binding, agent, working directory and manual confirmation.
- Pipeline rechecks routing immediately before adapter execution.
- Crash during dispatch is reconciled without false acknowledgement.

## Remaining

- Dedicated multi-process race/TOCTOU stress test.
- Binding-change/running-execution reroute stress test.
