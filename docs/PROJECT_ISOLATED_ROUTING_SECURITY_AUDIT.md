# Project-Isolated Routing Security Audit

## Verified

- Binding tuple includes project, connection, agent and binding.
- Execution context includes task, execution, prompt and prompt version.
- Dispatch revalidates project, connection, binding, agent, manual confirmation and working directory.
- Pipeline rechecks routing immediately before adapter selection and process dispatch.
- Missing, disabled, ambiguous and mismatched bindings remain fail-closed.
- Prompt delivery dispatch uses the already verified execution context.

## Remaining validation

Full concurrent-project race and TOCTOU stress execution remains partially covered by automated tests
and requires a dedicated multi-process host run.
