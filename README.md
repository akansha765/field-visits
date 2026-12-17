# Field Visits

A small app for field agents who visit shops all day, often without signal. Log a visit, see today's visits, and see which ones have synced.

React Native (Expo SDK 58) and TypeScript. The backend is a stub inside the app, so there is nothing else to start.

## Run it

You need Node 22.13 or newer, and an Android emulator or iOS simulator.

```bash
npm install && npm run android   # or: npm run ios (on a Mac)
```

Expo installs the matching Expo Go app on the emulator for you. With no emulator, `npm install && npm run web` opens the same app in a browser.

```bash
npm test            # sync, retry and restart tests
npm run typecheck
```

## Try it in a minute

1. Turn on **"pretend there is no signal"** at the bottom of the first screen. Airplane mode works too.
2. Log two visits. They show "Waiting to sync".
3. Close the app fully and open it again. The visits are still there.
4. The switch is off after a restart, so they start to sync. The fake server is slow and fails about 1 time in 3 on purpose, so you will probably see "Will retry" before "Synced".

## How it works

| File | What it does |
| --- | --- |
| `src/visitLog.ts` | Saves visits, syncs them and retries. **Start reading here.** |
| `src/fakeServer.ts` | The stub endpoint: slow, and fails on purpose |
| `src/TodayScreen.tsx`, `src/LogVisitScreen.tsx` | The two screens |
| `src/day.ts` | Decides which visits are on today's list |
| `App.tsx` | Connects storage, network status and screens |
| `__tests__/visitLog.test.ts` | The tests |

Saving and syncing are separate. Saving writes to the phone and finishes there. Syncing happens afterwards in the background, so the agent never waits for the network.

How it avoids losing a visit:

- **Saved first.** The form closes only after the visit is stored. If storing fails, the form stays open with everything still typed in.
- **Safe to resend.** Each visit gets its id on the phone. If the server saved a visit but its reply got lost, the app sends it again, and the server sees the same id and keeps one copy.
- **Safe to crash.** "Sending" is never stored. If the app dies mid-send, the visit is simply still waiting.
- **Retries.** After 2s, 4s, 8s and so on, up to a minute. It retries at once when signal returns, when the app is reopened, or on "Sync now". One failing visit does not block the others, and a request that hangs is dropped after 15 seconds.
- **Midnight.** An unsynced visit from an earlier day stays on the list until it syncs.

## Choices

- **AsyncStorage, one key per visit.** Enough for this much data, and writing one visit can't damage another. I would move to SQLite once we need queries or photos.
- **No navigation library.** Two screens need one piece of state.
- **The stub runs inside the app,** so there is no server to start and no address to set up on an emulator.

## What I checked

- 12 automated tests: restart while offline, retry timing, lost replies, hung requests, a crash while sending, and a full disk.
- The steps above, run in the browser build, plus double-tapping Save and going back with a half-filled form.
- The Android and iOS bundles compile.
- **Not checked yet:** a run on an emulator or a real phone.

## One thing I'd change

The app treats every failure the same, as "try again later". That is right for a bad signal, but wrong when the server refuses a visit, for example because the shop name is invalid. That visit would retry forever and the agent would never learn why. I would add a "needs attention" status that shows the reason and lets the agent fix the visit.

## What I'd do next

1. Sync while the app is closed. Today it syncs only while open.
2. Store the half-filled form too. It survives going back, but not the app being killed.
3. Clear old synced visits from the phone.
4. Add the shop photo, uploaded separately so a large file never holds up the visit itself.

## How it was built

The code, tests and this README were written with an AI assistant (Claude).
