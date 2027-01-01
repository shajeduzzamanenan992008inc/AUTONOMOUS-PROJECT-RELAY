# Final Live Agent Execution Report

## Claude Code

- Executable: discovered
- Version: `2.1.322`
- Authentication: `loggedIn=true`, OAuth token
- Non-interactive print mode: available
- Isolated smoke: attempted in a session-only Git repository
- Result: `FAIL`/`NOT_VERIFIED` because the CLI repeatedly reported
  `[claude-code:unrecognized_model]` and did not return within the bounded wait
- Process: stopped explicitly

## Codex CLI

- Executable: discovered
- Version: `codex-cli 0.167.2`
- Authentication: logged in using ChatGPT
- Read-only isolated smoke: started and reached the model turn
- Live result: `BLOCKED` by usage limit; no task changes were made

## Gemini CLI

- Executable: not discovered
- Live result: `BLOCKED`
- No global software installation was attempted

## Routing

Real execution is fail-closed by project, connection, agent, binding, task, execution, prompt
and prompt-version routing. No cross-project dispatch or silent fallback was used.
