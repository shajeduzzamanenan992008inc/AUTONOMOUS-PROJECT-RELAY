# Agent Routing and Isolation

Every dispatch is governed by:

- project ID
- chat connection ID
- agent ID
- binding ID
- task ID
- execution ID
- prompt ID and immutable prompt version

Exclusive routing is the default. Missing, disabled, mismatched or ambiguous bindings block
dispatch. The pipeline re-verifies the tuple immediately before process launch.
