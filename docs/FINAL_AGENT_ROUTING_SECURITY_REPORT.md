# Final Agent Routing Security Report

## Status

`AUTOMATED_ROUTING_SECURITY`: PASS
`ADVERSARIAL_HOST_VALIDATION`: NOT_TESTED

## Verified controls

- Project ID, chat connection ID, agent ID and binding ID are required in routing records.
- Task, execution, prompt ID and immutable prompt version are preserved in routing context.
- Pipeline dispatch re-verifies routing immediately before process launch.
- Missing, disabled, mismatched and ambiguous bindings fail closed.
- No silent fallback is permitted.
- Exclusive routing remains the default.
- Manual-confirmation routing is represented in the policy model.

## Security scenarios

- Project collision: implementation/test coverage present
- Missing binding: deny
- Disabled binding: deny
- Ambiguous binding: deny
- Mismatched agent: deny
- Unavailable agent: deny/no fallback
- Unauthorized project working directory: deny

Cross-process race, concurrent-project filesystem collision and running-execution reassignment require dedicated end-to-end host validation and are therefore NOT_TESTED.
