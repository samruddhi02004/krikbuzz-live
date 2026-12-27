# Required endpoints and tool names

Server: `https://krikbuzz-live-3uw9.onrender.com`, or `http://localhost:4000` on your computer.

## Required endpoints

These are the ones the brief names. All are built.

| Method and path | Login | Send | Returns |
| --- | --- | --- | --- |
| `GET /api/health` | | | `{ "status": "ok" }` |
| `POST /api/auth/signup` | | `{ email, password, name }` | 201 `{ token, user }` |
| `POST /api/auth/login` | | `{ email, password }` | `{ token, user }` |
| `GET /api/matches` | | | `{ matches, recent }` |
| `GET /api/matches/:id/balls?since=<seq>` | | | `{ balls, lastSeq, firstSeq, truncated }`, every stored ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | | | Missed balls in order, then live balls |
| `POST /api/matches/:id/predictions` | Fan | `{ innings, over, bucket }` | 201 `{ prediction }` |
| `GET /api/matches/:id/leaderboard` | | | `{ scope, game, leaderboard }` |
| `POST /api/matches/:id/chat` | Fan | `{ text }` | 201 `{ message }` |
| `POST /api/matches/:id/ask` | Fan | `{ question }` | `{ answer, grounded, intent, routedBy }` |
| `POST /api/matches/:id/simulate` | Admin | `{ balls?, outcome? }` | `{ balls }` |

The always-live match has the id `demo`. A second match has the id `capital`.

- **Login** means the header `Authorization: Bearer <token>`. An admin can use every fan route.
- **`bucket`** is `0-5`, `6-10` or `11+`. **`over`** counts from 1 to 20. **`innings`** is 1 or 2.
- **`simulate`** bowls 1 to 30 balls. `outcome` is `0`, `1`, `2`, `3`, `4`, `6`, `W`, `wide`, `noball`, `bye` or `legbye`. Leave it out for a random ball.

## Extra endpoints

| Method and path | Login | Returns |
| --- | --- | --- |
| `GET /api/auth/me` | Fan | `{ user }` |
| `GET /api/matches/:id` | | `{ match }`: full scorecard, squads, innings summaries and the next over to predict |
| `GET /api/matches/:id/predictions/me` | Fan | `{ predictions }`, your last 60 |
| `GET /api/matches/:id/leaderboard?scope=game` | | The leaderboard for the current game only |
| `GET /api/matches/:id/chat` | | `{ messages }`, the last 60 |

## Errors

Every error looks like `{ "error": "Message for the fan", "code": "machine_code" }`.

| Status | Code | When |
| --- | --- | --- |
| 400 | `invalid` | A field is missing or wrong |
| 401 | `unauthorized`, `bad_login` | No valid token, or a wrong email or password |
| 403 | `forbidden` | A fan calls `simulate` |
| 404 | `not_found` | No such match or endpoint |
| 409 | `email_taken`, `duplicate`, `too_early` | The email is used, the over is already predicted, or it isn't open yet |
| 422 | `blocked` | Chat moderation refused the message |
| 423 | `locked` | The over has started |
| 429 | `rate_limited` | Over 5 chat messages in 10 seconds, 20 questions a minute, or 20 logins in 15 minutes. Includes `retryAfterMs` |

## WebSocket messages

On connecting, the server sends `snapshot`, then each missed `ball`, then `ready`, then live messages. Leave out `since` to get live balls only.

| From the server | Carries |
| --- | --- |
| `snapshot` | The full match, `lastSeq`, `from` and `truncated` |
| `ball` | One delivery, with its `seq`, the new score and the changed scorecard rows |
| `ready` | The replay is finished |
| `commentary` | A better line for one `seq` |
| `chat` | One new message |
| `leaderboard` | The top 20, after an over with predictions is scored |
| `innings_summary` | Headline and three highlights |
| `presence` | How many fans are watching |
| `reactions` | Emoji counts |
| `pong` | Reply to `ping` |

| From the client | |
| --- | --- |
| `{ "type": "react", "emoji": "🔥" }` | Also 👏 😱 💔 🏏 |
| `{ "type": "ping" }` | |

The app also adds `recent=300` on its first connection, to get only recent balls instead of the whole archive.

A ball, shortened:

```json
{ "type": "ball", "seq": 412, "game": 2, "innings": 1, "over": 5, "ball": 3, "label": "4.3",
  "runs": 4, "batRuns": 4, "extras": 0, "isLegal": true, "isWicket": false,
  "score": { "runs": 41, "wickets": 1, "overs": "4.3", "runRate": 9.11 }, "commentary": "..." }
```

## Try it

```bash
BASE=https://krikbuzz-live-3uw9.onrender.com
curl $BASE/api/health

TOKEN=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"fan@krikbuzz.test","password":"Fan-demo-2026"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')

curl -X POST $BASE/api/matches/demo/ask -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"question":"Who is the top scorer?"}'
```

## AI functions in the code

The brief sets no tool names. These are the names used here. The model is not given callable tools: it returns JSON, and the code checks it.

| Function | File in `server/src` | Job |
| --- | --- | --- |
| `Llm.json` | `llm.ts` | Calls the provider and reads its JSON. Tries the next provider if one fails |
| `isGrounded` | `grounding.ts` | Checks numbers, player names and milestones against the facts |
| `ruleLine` | `commentary.ts` | Writes the instant line without AI |
| `acceptLine` | `commentary.ts` | Accepts or rejects an AI line for a ball |
| `ask` | `ask.ts` | Answers a question, or refuses it |
| `routeLocally` | `ask.ts` | Picks a query without AI |
| `answer` | `ask.ts` | Computes the answer from the scorecard |
| `moderate` | `moderation.ts` | Allows or blocks a message |
| `looksAbusive` | `moderation.ts` | The word list |
| `summarise` | `summary.ts` | Computes the headline and three highlights |
| `polish` | `summary.ts` | Lets AI reword them |

### The 26 "Ask the match" queries

`score`, `innings_score`, `target`, `run_rate`, `top_scorer`, `top_wicket_taker`, `best_strike_rate`, `best_economy`, `most_sixes`, `most_fours`, `player`, `batters`, `bowler`, `last_ball`, `this_over`, `over`, `best_over`, `last_wicket`, `wickets`, `fours`, `sixes`, `extras`, `partnership`, `overs_left`, `result`, `teams`

## Tools and services

| Area | Used |
| --- | --- |
| App | React Native 0.88, Expo SDK 58, Expo Router, React 19, TypeScript |
| Server | Node 22, Express 5, `ws`, `zod`, `jsonwebtoken`, TypeScript |
| Storage | Postgres 17 on Render, PGlite (embedded Postgres) on your computer, Redis through `ioredis` (optional) |
| AI providers | Gemini (`gemini-3.8-flash`), Groq and OpenRouter (`openai/gpt-oss-20b`). None is switched on yet |
| Tests | Vitest for the server, Jest with React Native Testing Library for the app, and `check:live` for 50 live clients |
| Hosting | Render (server and database), Vercel (web app) |
| Builds | GitHub Actions, workflow **Build mobile app** |
| Built with | Claude (Anthropic) as the coding agent |
