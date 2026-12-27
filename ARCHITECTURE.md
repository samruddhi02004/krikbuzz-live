# Architecture

How Krikbuzz Live works, what it stores, and what was given up to keep it simple.

## Diagram

```mermaid
flowchart LR
  subgraph Clients
    P["Phone app<br/>React Native"]
    W["Web app and PWA<br/>Vercel"]
  end
  subgraph Server["Node server on Render"]
    API["Express API<br/>auth, predictions, chat, ask"]
    HUB["WebSocket hub<br/>replay and fan-out"]
    ENG["Engine<br/>bowls every 2.5 s"]
    BUS["Event bus"]
    COM["Commentator<br/>batches, off the ball loop"]
  end
  DB[("Postgres")]
  RED[("Redis<br/>only for 2+ instances")]
  LLM["AI provider<br/>Gemini, Groq or OpenRouter"]
  P & W -- "HTTPS" --> API
  P & W <-- "WebSocket" --> HUB
  API --> DB
  API -- "chat" --> BUS
  API -. "moderate, route question" .-> LLM
  ENG -- "1. store ball" --> DB
  ENG -- "2. publish" --> BUS
  BUS --> HUB
  HUB -- "fill gaps" --> DB
  BUS <-.-> RED
  ENG --> COM
  COM -.-> LLM
  COM -- "checked line" --> BUS
```

Dotted lines are optional. The app works without Redis and without an AI provider, and the live site has neither today.

## What happens on each ball

```mermaid
sequenceDiagram
  participant E as Engine
  participant D as Postgres
  participant H as Hub
  participant F as Fans
  participant A as AI
  E->>D: Lock the match row
  E->>E: Roll the ball and apply the rules
  E->>D: Save state, ball and prediction points together
  E->>H: Publish the ball, with a rule-written line
  H->>F: Send to every fan
  E-->>A: Later, ask for a better line
  A-->>H: Line passes the check
  H-->>F: Replace the line
```

The ball is stored before anyone sees it, so a fan can never see a ball that the database doesn't have. AI comes after the ball is sent, so a slow model can't delay the score.

## Where the code is

| Part | File | Job |
| --- | --- | --- |
| Rules | `server/src/cricket.ts` | Pure functions: take a delivery, return the new state and the ball event |
| Simulator | `server/src/simulator.ts` | Rolls the next ball from the match situation and batting skill |
| Engine | `server/src/engine.ts` | Bowls, stores, then publishes. Only one instance bowls |
| Bus | `server/src/bus.ts` | Passes events inside one server, or between servers through Redis. Also counts rate limits |
| Hub | `server/src/hub.ts` | WebSockets, replay, fan count, reactions |
| API | `server/src/app.ts` | Every HTTP route and its input checks |
| Auth | `server/src/auth.ts` | Passwords, tokens, roles |
| Predictions | `server/src/predictions.ts` | Locking, scoring, leaderboard |
| AI | `llm.ts`, `grounding.ts`, `commentary.ts`, `ask.ts`, `moderation.ts`, `summary.ts` in `server/src` | Calls the model and checks what it says |
| Database | `server/src/db.ts` | Tables, transactions, the leader lock |
| App connection | `mobile/src/lib/connection.ts` | Socket, reconnect, offline copy |
| App scorecard | `mobile/src/lib/score.ts` | Adds each ball to the scorecard |
| Screens | `mobile/app`, `mobile/src/tabs`, `mobile/src/ui` | Pages, the five match tabs, shared parts |

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  matches ||--o{ balls : has
  matches ||--o{ games : finishes
  matches ||--o{ innings_summaries : has
  matches ||--o{ predictions : has
  matches ||--o{ chat_messages : has
  users {
    uuid id PK
    text email UK
    text name
    text password_hash
    text role "fan or admin"
  }
  matches {
    text id PK "demo, capital"
    text title
    text venue
    jsonb state "full scorecard now"
    int last_seq
  }
  balls {
    text match_id PK, FK
    int seq PK "1, 2, 3 ..."
    int game
    int innings
    int over_no
    int runs
    bool is_wicket
    jsonb event "what fans receive"
  }
  games {
    text match_id PK, FK
    int game PK
    text result
    text winner
    jsonb scores
  }
  innings_summaries {
    text match_id PK, FK
    int game PK
    int innings PK
    jsonb summary
  }
  predictions {
    bigint id PK
    text match_id FK
    uuid user_id FK
    int game
    int innings
    int over_no
    text bucket "0-5, 6-10, 11+"
    text status "pending, scored, void"
    int points
    int actual_runs
  }
  chat_messages {
    bigint id PK
    text match_id FK
    uuid user_id FK
    text name
    text text
  }
```

An eighth table, `settings`, holds the generated token secret when `JWT_SECRET` isn't set.

- **A match loops forever.** `matches` has one row per fixture. `game` counts up each time it restarts, and `seq` never resets.
- **`(match_id, seq)` is the key of `balls`.** Two balls can't share a number.
- **`(match_id, game, innings, over_no, user_id)` is unique in `predictions`.** The database itself refuses a second prediction for an over.
- **The scorecard is stored twice on purpose:** as `matches.state` for quick reads, and as `balls` for replay. One transaction writes both.

## How does a reconnecting fan get missed balls?

1. Every ball has a number, `seq`, that only goes up. The app remembers the last one it applied.
2. When it reconnects, it opens `/ws?matchId=demo&since=<last seq>`.
3. The hub sends a `snapshot`, then every stored ball after that number in order, then `ready`.
4. The hub sends the replay and marks the fan as live in one uninterrupted step, so no new ball can fall between the two.
5. The app ignores any `seq` it already has, so a repeat does no harm.

The app also replaces a connection that has been silent for 10 seconds, spreads out its retries, and reconnects at once when it returns to the screen. If Redis drops a message, the hub sees the gap in the numbers and reads the missing balls from Postgres.

Each match keeps its last 12 games, about two hours of play. A fan who was away longer gets the current scorecard and the balls that remain, with `truncated: true`.

## How is the AI stopped from inventing statistics?

- **Ask the match:** the model never writes an answer. It picks one of 26 fixed queries, and code computes the answer from the scorecard. A question that fits none is refused.
- **Commentary:** a rule-written line goes out with the ball. The AI line replaces it only if every number and player in it is in that ball's data, and it claims no four, six or wicket that didn't happen.
- **Innings summary:** code computes the headline and three highlights. The model may only reword them, and a sentence that adds a number or a name is dropped.

The check is `isGrounded` in `server/src/grounding.ts`. It covers numbers, player names and milestone words such as "century". It can't judge a wrong description that uses none of these, such as calling a drive a pull.

## How are predictions kept fair?

Bowling a ball and saving a prediction both lock the same match row. A prediction is therefore saved before the over's first ball, or refused with 423. Points are written in the same transaction as the over's last ball. If an innings ends early, predictions for overs that were never bowled become `void`.

Predictions are open for the next over and the one after it.

## What breaks first at 100,000 fans?

These are estimates from the code, not load tests. The largest test so far was 2,000 clients on one computer, where every ball reached all of them within 45 ms.

1. **Requests at the end of an over.** Each signed-in app on a match screen asks for its predictions when an over is scored. With 100,000 fans, that is up to 100,000 database queries at nearly the same moment, through a pool of 10 connections. The home screen also asks for scores every 4 seconds. *Fix:* send the result over the socket, cache the match list, and add a random delay.
2. **Sending each ball.** A ball is about 1.3 KB, so one ball to 100,000 fans is about 130 MB. One Node process can't send that every 2.5 seconds. *Fix:* more instances behind a load balancer. Redis already carries balls between them.
3. **Everyone reconnecting at once.** Retries are spread out, replays come from memory, and fans who arrive between two balls share one snapshot. Each app also loads chat and the leaderboard after connecting, and those are not cached.
4. **Chat.** Every message goes to every fan. It would need rooms or sampling.
5. **The leaderboard query.** It adds up a match's predictions each time. It should become a running total per fan.

## Trade-offs

| Choice | Why | What it costs |
| --- | --- | --- |
| Plain WebSockets (`ws`), not Socket.IO | The brief's tests use `/ws` directly, and replay by `seq` was needed anyway | Reconnecting had to be written by hand |
| Postgres, with an embedded version for local use | One set of SQL everywhere, and no database to install | The embedded version supports one server process only |
| Match state as one JSON column | One read gives the whole scorecard, and one row to lock keeps predictions fair | Reports across matches need the `balls` table |
| One instance bowls, chosen by a Postgres lock | No extra service, and another instance takes over if it stops | A pause of a few seconds during a takeover |
| Balls kept in memory for replay | A reconnect needs no ball query | Memory grows with `RETAIN_GAMES`, on every instance |
| Rule-written line first, AI line later | The feed never waits, and every ball has a line | A line can change a few seconds after it appears |
| AI picks a query and code answers | No number can be invented | Only 26 kinds of question are answered |
| AI commentary only while someone is watching | Saves a small free quota | Balls nobody watched keep the rule-written line |
| If AI moderation fails, the word list decides | Chat keeps working | Clever abuse can get through during an outage |
| 30-day login tokens | Fans stay logged in | A token can't be cancelled early, though a role change applies at once |
| One React Native codebase for phone and web | One set of screens to maintain | The web download is larger than a web-only page |
| Free hosting | No cost | The server sleeps when idle, matches pause, and the database expires after 30 days |

## Security

- Passwords are hashed with scrypt and a random salt.
- A token carries only a user id. The role is read from the database on every request, and sign-up ignores any role it is sent.
- Login, chat and questions are rate limited. **Sign-up is not, which is a known gap.**
- All SQL uses parameters, and every request body is checked with zod.
- On phones the token is kept in the system keychain. Browsers use local storage.
- Questions and chat messages are passed to the model as data, with instructions not to follow them. Even if a question fooled the model, it could only choose a different query.
