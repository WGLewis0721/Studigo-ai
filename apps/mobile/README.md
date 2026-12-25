# Studigo for iPhone and iPad

The same Studigo as the website: one account, one saved progress, one set of rules. Only the screens are the app's own.

- `src/app` screens · `src/ui` the game's look · `src/studigo` the character · `src/lib` sign-in and the server
- `@/…` is `apps/web`, `@studigo/…` is `packages/`, `~/…` is this app's `src`. New rules go in the first two, never here.
- `scripts/simulator.mjs` picks the newest iPhone and iPad the installed iOS can run, and `scripts/flow.mjs` writes the taps for them.
- `scripts/pack.mjs` puts the character's files and the drawings into `src/packed` before every bundle.

It started from the untracked `studigo-learn` Expo scaffold on William's PC. Expo SDK 57.

## Run it

It needs the website running, because the server owns everything. Copy `.env.example` to `.env`, fill in the public anon key, then:

```
npm install
npx expo start
```

On a real phone, `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SUPABASE_URL` must be addresses the phone can reach.

## How it is checked

The "iPhone and iPad app" workflow plays the app as a web page against the real server (`scripts/program/native-app-evidence.mjs`, then `native-app-more-evidence.mjs`), and writes the last visit down. It builds the app on a Mac and plays that visit on an iPhone and an iPad simulator. Pictures of every step are kept with the run.

## Needs a real iPhone and iPad

A simulator cannot answer these:

- Taking a picture of a page with the camera, and whether the words in it are read well
- How smoothly Studigo moves, how warm the phone gets, and what he costs in battery
- His voice, the game's sounds with the ring switch off, and the small bumps in the hand
- "Read it to me" with the phone's own voices, and his mouth following it
- Large text, VoiceOver, and typing with the keyboard on a small phone
- Losing the internet in the middle of a round, and coming back to the app a day later
- Printing and sending a study pack from the share sheet
- Filling in the password from the phone's own password keeper, and at "Delete this account"
