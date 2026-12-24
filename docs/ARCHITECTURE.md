# How Krikbuzz Live works

```
phone / browser ──HTTP──▶ Express API ──▶ Postgres
       ▲                      │             ▲
       └──WebSocket── Hub ◀── Bus ◀── Engine (one leader bowls)
                              │
                         Redis (optional, between instances)
```

| Part | File | Job |
| --- | --- | --- |
| Rules | `server/src/cricket.ts` | Pure functions: apply a delivery, get the new state and the ball event |
| Simulator | `server/src/simulator.ts` | Rolls the next ball from match situation and batting skill |
| Engine | `server/src/engine.ts` | Bowls every 2.5 s, stores, then publishes |
| Hub | `server/src/hub.ts` | WebSockets, replay, presence, reactions |
| Predictions | `server/src/predictions.ts` | Locking, scoring, leaderboard |
| Ask | `server/src/ask.ts` | Question to query, query to answer |
| App connection | `mobile/src/lib/connection.ts` | Socket, reconnect, offline copy |
| App scorecard | `mobile/src/lib/score.ts` | Folds each ball into the scorecard |

## How does a reconnecting fan get missed balls?

Every ball has a sequence number that only goes up. The app remembers the last one it applied and reconnects with `?since=<seq>`. The hub sends each stored ball after that number and then marks the client live, in one synchronous step, so no new ball can fall between the replay and the live feed. The client ignores any number it already has.

The app also replaces a connection that goes silent for 10 seconds, spreads out its retries, and reconnects at once when it returns to the foreground. If Redis drops a message, an instance notices the gap in the numbers and reads the missing balls from Postgres.

Each looping match keeps the balls of its last 12 games, about two hours. A fan who has been away longer gets the current scorecard and the balls that are kept, with `truncated: true`. Change this with `RETAIN_GAMES`.

## How is the AI stopped from inventing statistics?

- **Ask the match:** the model never writes an answer. It turns the question into one of 26 fixed queries, and code computes the answer from the scorecard. A question that fits none of them is refused. Without a key, pattern matching does the routing.
- **Commentary:** a rule-written line goes out with the ball. The AI line arrives later and replaces it only if every number and player in it is in that ball's data, and it doesn't claim a four, six or wicket that didn't happen.
- **Innings summary:** code computes the headline and three highlights. The model may reword each one, and a reworded line that adds a number or a name is dropped.

Commentary runs in batches outside the ball loop, and only while someone is watching, so a slow or rate-limited model can't delay a ball.

## How are predictions kept fair?

Bowling a ball and saving a prediction both lock the same match row. A prediction is therefore stored before the over's first ball or refused. A unique key allows one per fan per over. Points are written in the same transaction as the over's last ball. If an innings ends early, predictions for overs that were never bowled are voided.

Predictions are open for the next over and the one after it.

## What breaks first at 100,000 fans?

1. **Sending.** Every ball becomes 100,000 socket writes, and one Node process handles a limited number of those each second. Run more instances behind a load balancer. Redis already carries balls between them.
2. **Reconnect storms.** When a tower or an instance drops, thousands return together. Retries are spread out, replays come from memory, and one snapshot is shared by everyone who arrives between two balls.
3. **Chat.** Every message goes to everyone, so its cost grows with fans times messages. It would need rooms or sampling well before the score feed needs help.
4. **The leaderboard query.** It adds up a match's predictions at the end of each over. At that size it should be a running total per fan.

Only one instance bowls. It holds a Postgres advisory lock, and another takes over if it stops.

## Security

Passwords are hashed with scrypt and a random salt. Tokens carry only a user id; the role is read from the database on every request. Sign-up ignores any role it is sent. Login, chat and questions are rate limited. On phones the token is in the system keychain.
