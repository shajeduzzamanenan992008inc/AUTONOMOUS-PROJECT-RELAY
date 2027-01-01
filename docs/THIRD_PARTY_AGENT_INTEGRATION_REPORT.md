# Third-Party Agent Integration Report

## Executable status

| Agent | Executable discovery | Version evidence | Live prompt execution |
| --- | --- | --- | --- |
| Claude Code | PASS | `2.1.322 (Claude Code)` | NOT_TESTED |
| OpenAI Codex | PASS | `codex-cli 0.167.2` | NOT_TESTED |
| Gemini CLI | NOT_INSTALLED | None | BLOCKED |

## Test evidence

- Agent-adapter suite: 6 passed
- Fixture launch and cancellation tests: PASS
- Live version detection: PASS for Claude and Codex
- Gemini executable discovery: absent

Live prompt execution was not attempted because it can invoke external paid/authenticated services and requires explicit authorization. No live success is claimed.
