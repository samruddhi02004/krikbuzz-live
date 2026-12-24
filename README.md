# Krikbuzz Live

A live cricket match centre. The phone app is React Native (Expo). The server bowls an always-live simulated match, sends every ball to every fan, and runs predictions, chat and "Ask the match".

## Run it

You need [Node](https://nodejs.org) 22.13 or newer.

```bash
npm run setup      # once
npm run server     # terminal 1: http://localhost:4000
npm run app        # terminal 2: shows a QR code
```

- **On your phone:** install Expo Go, join the same Wi-Fi as your computer, and scan the QR code. The app finds the server on your computer by itself. If your firewall asks, allow Node on private networks.
- **In a browser:** press `w` in terminal 2.
- **One link for everything:** run `npm run build:web`, restart the server, and open http://localhost:4000. This is the version to deploy.

The app uses Expo SDK 58. The Expo Go in the app stores follows the newest SDK, so if it says the version doesn't match, get the SDK 58 build from [expo.dev/go](https://expo.dev/go).

### AI and admin

Copy `server/.env.example` to `server/.env`. Add a Gemini, Groq or OpenRouter key to turn on AI commentary, moderation, question routing and innings summaries. Without a key, built-in rules do each of those jobs. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to get an admin account, which can bowl balls from the Live tab.

### Installable Android app

On GitHub, open **Actions**, choose **Build mobile app**, and press **Run workflow**. It never starts by itself. When it finishes, download the APK from the bottom of the run's page, unzip it, and open it on an Android phone.

Enter your server's address when you start it. If you leave it empty, set the address in the app under Profile. A build with an `https://` address refuses plain `http://` servers.

The APK is signed with Expo's shared debug key. That is fine for testing, but the Play Store needs your own key.

## Deploy

### Render and Vercel

Render runs the server and its database. Vercel hosts the web app.

1. **Render:** open [Blueprints](https://dashboard.render.com/blueprints), choose **New Blueprint Instance**, and pick this repository. `render.yaml` sets everything up. Enter an email for the admin account when it asks. Copy the server's address, which ends in `.onrender.com`.
2. **Vercel:** [import](https://vercel.com/new) this repository and leave the root directory as it is. Add the environment variable `EXPO_PUBLIC_API_URL` with the Render address, then deploy.
3. **Android app:** give the same Render address to the **Build mobile app** workflow.

On Render's free plan the server sleeps after 15 minutes with no visitors and takes about a minute to wake, and the matches pause meanwhile. The free database expires 30 days after it is created. Paid plans remove both limits.

### One container

The `Dockerfile` builds one container with the web app and the server.

- Set `DATABASE_URL` to a Postgres database. Without it, data lives inside the container and is lost when the container is replaced.
- Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and an AI key.
- The match needs a server that stays awake. Hosts that put idle apps to sleep will pause it.
- For two or more instances, also set `REDIS_URL`.

## Test

```bash
npm test                                                   # both test suites
npm --prefix server run check:live -- https://your-link 50 30   # 50 live clients for 30 seconds
```

`docs/ARCHITECTURE.md` explains how it works and why. `docs/API.md` lists the endpoints.
