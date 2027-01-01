# Final End-to-End Verification

| Scenario | Status | Evidence |
| --- | --- | --- |
| Complete task | NOT_TESTED | No authorized live external prompt/agent run |
| Failed task/correction | NOT_TESTED | Fixture tests exist; no live provider run |
| Project isolation | PASS automation | Routing tests and server-side binding checks |
| Runtime recovery | NOT_TESTED | Recovery implementation exists; full host crash test unavailable |
| Notification independence | NOT_TESTED | Settings are independent; live desktop/Telegram test timed out |
| Backup recovery | NOT_TESTED | Backup creation passed; restore not executed |
| Unauthorized routing | PASS automation | Missing/wrong auth and routing deny behavior |
| Desktop restart | NOT_TESTED | Launcher exists; full restart proof unavailable |
