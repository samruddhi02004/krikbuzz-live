# Krikbuzz Live

A live cricket match centre. Scores update ball by ball, and fans can predict overs, chat and ask questions about the match.

- **Web app:** https://krikbuzz-live-seven-iota.vercel.app
- **Server:** https://krikbuzz-live-3uw9.onrender.com ([health check](https://krikbuzz-live-3uw9.onrender.com/api/health))

The server runs on a free plan and sleeps after 15 minutes without visitors. The first visit after that takes about a minute.

The phone and web app is one React Native (Expo) codebase. The server is Node with Express, WebSockets and Postgres. Matches are simulated, and all teams and players are fictional.

| More | |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagram, data model, trade-offs, and what breaks first at 100,000 fans |
| [ENDPOINTS_AND_TOOLS.md](ENDPOINTS_AND_TOOLS.md) | Every endpoint, WebSocket message, AI function and tool |

## Setup

You need [Node](https://nodejs.org) 22.13 or newer. You don't need to install a database.

```bash
npm run setup      # once: installs the server and the app
npm run server     # terminal 1: http://localhost:4000
npm run app        # terminal 2: shows a QR code
```

- **In a browser:** press `w` in terminal 2.
- **On your phone:** install Expo Go, join the same Wi-Fi as your computer, and scan the QR code. The app uses Expo SDK 58. If Expo Go reports a version mismatch, get the SDK 58 build from [expo.dev/go](https://expo.dev/go).
- **Both from one address:** run `npm run build:web`, restart the server, and open http://localhost:4000.

### Settings: `.env.example`

Every setting is optional. To change one:

```bash
cp server/.env.example server/.env
```

Then edit `server/.env` and restart the server.

| Name | Default | What it does |
| --- | --- | --- |
| `PORT` | `4000` | Server port |
| `BALL_INTERVAL_MS` | `2500` | Time between balls |
| `RETAIN_GAMES` | `12` | Games of each match kept for replay |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | empty | Creates the admin account. The password needs 10 characters or more |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | empty | Turns on AI. One is enough |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL` | see the file | Changes the model |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | empty | Any other OpenAI-compatible service |
| `AI_COMMENTARY_INTERVAL_MS` | `6000` | Time between commentary requests |
| `DATABASE_URL` | empty | Postgres address. Empty means the embedded database |
| `DATA_DIR` | `./data/pg` | Folder of the embedded database |
| `REDIS_URL` | empty | Needed only for two or more server instances |
| `JWT_SECRET` | generated | Signs login tokens |

The app has one setting, `EXPO_PUBLIC_API_URL`, which is the server's address. You need it only when the web app is hosted apart from the server, or for a phone build.

## Test logins

| Role | Email | Password | Where |
| --- | --- | --- | --- |
| Fan | `fan@krikbuzz.test` | `Fan-demo-2026` | Live site. It is a shared account, so don't store anything private in it |
| Fan | any email | your choice, 6 characters or more | Live site or your computer. Use **Sign up**. No confirmation email is sent |
| Admin | `ADMIN_EMAIL` in your `server/.env` | `ADMIN_PASSWORD` in your `server/.env` | Your computer |
| Admin | shared privately with reviewers | shared privately with reviewers | Live site |

An admin gets extra buttons on a match's **Live** tab to bowl the next ball, a four, a six, a wicket or a wide.

## Feature status

Checked on 26 December 2026.

| | Feature | Status | Notes |
| --- | --- | --- | --- |
| M1 | Sign-up, login, fan and admin roles | Done | The role is read from the database on every request |
| M2 | Every ball stored in sequence, correct scoreboard | Done | Tested over 200 random games |
| M3 | Live updates and replay after a lost connection | Done | On the live link, 50 clients got every ball within about 0.12 s of each other |
| M4 | Over predictions, locking, scoring, live leaderboard | Done | One per fan per over, enforced by the database |
| M5 | Fan chat, rate limit, moderation | **Partly live** | Chat and the rate limit are live. A word list blocks abuse. The AI check is built but needs a key |
| M6a | AI commentary for every ball | **Partly live** | Every ball has a line, but built-in rules write it until a key is set |
| M6b | Ask the match | **Partly live** | Answers come from stored data and work now. AI understanding of the question needs a key |
| M7 | Mobile layout, loading, empty and error states, accessibility | Done | Light and dark modes, screen-reader labels, reduced motion |
| G1 | Two server instances with Redis | Built, not live | Tested on one computer. The live site runs one instance |
| G2 | Innings summary with three highlights | **Partly live** | Facts are computed from the scorecard. AI rewording needs a key |
| Bonus | Offline scorecard (PWA) | Done | The last scorecard you opened is kept on the device |
| Bonus | Voice questions | Done | The microphone works in browsers that support speech recognition. Phones use the keyboard's dictation. Answers can be read aloud |
| Bonus | Push notifications for wickets | **Not built** | |

### Not finished or not tested

- **No AI key is set on the live server.** The AI code is tested against a stand-in model, never a real provider.
- **iOS** has never been built or run. **Android** has run on one phone, as a preview build.
- The latest fix to the opening logo animation hasn't been confirmed on a phone.
- The store (production) builds and the `Dockerfile` have never been run.
- Sign-up has no rate limit, and there is no password reset or email confirmation.
- The free database expires on 23 January 2027.

## AI usage log

There are two kinds of AI use here: AI that wrote the project, and AI that runs inside it.

### AI that helped build it

Claude (Anthropic), working as a coding agent, wrote the code, the tests and these documents. People on the project gave the brief, chose the direction, reviewed the results, merged the pull requests and tested on a phone. Commits carry the repository owner's name, not Claude's.

| Date | Work | What Claude did | What people did |
| --- | --- | --- | --- |
| 24 Dec 2026 | Server | Wrote the cricket rules, simulator, API, WebSocket hub, predictions, chat, AI features and tests | Gave the brief |
| 24 Dec 2026 | App | Wrote the React Native app and its tests | Chose React Native and asked for a professional, interactive design |
| 24 Dec 2026 | Design | Replaced the theme with blue and saffron, added the scoreboard animations | Rejected the first green theme, asked for score animations |
| 24 Dec 2026 | Logo | Added the logo film and the tap animation, recoloured its background | Supplied the logo film, chose the blue background |
| 24 Dec 2026 | Builds | Wrote the manual GitHub workflow | Asked for manual runs, the device choice and the preview or production choice, and ran the build |
| 24 Dec 2026 | Hosting | Set up Render and Vercel and checked the live site | Created the accounts and connected GitHub |
| 24 Dec 2026 | Logo fix | Found and fixed the cause | Found the fault on a real phone and sent a recording |
| 26 Dec 2026 | Documents | Wrote this README, the architecture notes and the endpoint list from the code | Asked for them |

Mistakes in Claude's work that were found and fixed include score plates that vanished after a flip, a running total that showed wrong numbers while it changed, and a logo film that never started on Android.

### AI that runs inside the app

| Feature | What the model does | What stops it going wrong |
| --- | --- | --- |
| Commentary | Rewrites the line for each ball | A line with a number, player, boundary or wicket that isn't in that ball's data is thrown away |
| Ask the match | Picks one of 26 fixed queries | It never writes the answer. Code computes it from the scorecard |
| Chat moderation | Says block or allow | A word list runs first. If the model fails, the word list decides alone |
| Innings summary | Rewords facts already computed | A sentence that adds a number or a name is dropped |

It works with Gemini, Groq, OpenRouter or any OpenAI-compatible service. No key is set on the live server yet.

## Test

```bash
npm test             # 24 server tests and 15 app tests
npm run typecheck
npm --prefix server run check:live -- http://localhost:4000 50 30
```

The last command connects 50 live clients for 30 seconds, drops one, and checks that it gets every missed ball. Give it any server's address.

## Phone builds

On GitHub, open **Actions**, choose **Build mobile app** and press **Run workflow**. It never starts by itself. Pick the device and the build type. The finished app is at the bottom of the run's page.

| | Preview, for testing | Production, for the stores |
| --- | --- | --- |
| **Android** | An APK. Unzip it and open it on an Android phone | An AAB for the Play Store. Needs your upload key |
| **iOS** | An app for the iPhone simulator on a Mac. It can't be installed on an iPhone | An IPA for App Store Connect. Needs a paid Apple Developer account |

A build with an `https://` address refuses plain `http://` servers. If a preview has no address, set one in the app under Profile.

Production builds read their keys from **Settings > Secrets and variables > Actions**. Never commit them.

- **Android:** `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Make a keystore once with `keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`, and keep a backup.
- **iOS:** `APPLE_TEAM_ID`, `APP_STORE_KEY_ID`, `APP_STORE_ISSUER_ID` and `APP_STORE_KEY_P8` (the text of the `.p8` file). The App Store Connect key needs the Admin role.

## Deploy

1. **Render (server and database):** open [Blueprints](https://dashboard.render.com/blueprints), choose **New Blueprint Instance** and pick this repository. `render.yaml` sets it up. Enter an admin email when it asks, and add an AI key under **Environment**. Copy the address ending in `.onrender.com`.
2. **Vercel (web app):** [import](https://vercel.com/new) this repository and leave the root directory as it is. Set `EXPO_PUBLIC_API_URL` to the Render address, then deploy.
3. **Phone app:** give the same Render address to the **Build mobile app** workflow.

On Render's free plan the matches pause while the server sleeps, and the database expires 30 days after it is created. Paid plans remove both limits.

To run it all in one container, use the `Dockerfile`. Set `DATABASE_URL`, or the data is lost when the container is replaced. For two or more instances, also set `REDIS_URL`.
