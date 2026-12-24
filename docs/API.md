# API

Errors look like `{ "error": "Message for the fan", "code": "machine_code" }`. Send `Authorization: Bearer <token>` where a login is needed.

| Method and path | Login | Notes |
| --- | --- | --- |
| `GET /api/health` | | `{ "status": "ok" }` |
| `POST /api/auth/signup` | | `{ email, password, name }`, returns `{ token, user }` with 201 |
| `POST /api/auth/login` | | `{ email, password }`, returns `{ token, user }` |
| `GET /api/auth/me` | yes | |
| `GET /api/matches` | | Live matches and recent results |
| `GET /api/matches/:id` | | Full scorecard and the next over to predict |
| `GET /api/matches/:id/balls?since=<seq>` | | `{ balls }`, every stored ball after `seq` |
| `POST /api/matches/:id/predictions` | yes | `{ innings, over, bucket }`. 409 for a second go or too early, 423 once the over has started |
| `GET /api/matches/:id/predictions/me` | yes | |
| `GET /api/matches/:id/leaderboard?scope=all\|game` | | |
| `GET /api/matches/:id/chat` | | Last 60 messages |
| `POST /api/matches/:id/chat` | yes | `{ text }`. 422 when moderated, 429 after 5 messages in 10 seconds |
| `POST /api/matches/:id/ask` | yes | `{ question }`, returns `{ answer, grounded }` |
| `POST /api/matches/:id/simulate` | admin | `{ balls?: 1-30, outcome?: "0"-"6", "W", "wide", "noball", "bye", "legbye" }` |

Overs count from 1. `bucket` is `0-5`, `6-10` or `11+`. A match loops through games, so `innings` is 1 or 2 and `game` counts up.

## WebSocket

`/ws?matchId=<id>&since=<seq>`. Leave out `since` to get live balls only.

The server sends `snapshot`, then every missed `ball` in order, then `ready`, then live messages: `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary`, `presence` and `reactions`. A client can send `{ "type": "react", "emoji": "🔥" }`.

A ball, shortened:

```json
{ "type": "ball", "seq": 412, "game": 2, "innings": 1, "over": 5, "ball": 3, "label": "4.3",
  "runs": 4, "batRuns": 4, "extras": 0, "isLegal": true, "isWicket": false,
  "score": { "runs": 41, "wickets": 1, "overs": "4.3", "runRate": 9.11 }, "commentary": "..." }
```
