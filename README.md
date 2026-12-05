# Beacon of Hope · Mobile (Expo)

An Android-first Christian devotional app with an offline Bible reader and a Scripture-aware notebook, built with **Expo SDK 58**, React Native, and TypeScript. This is the standalone mobile repository. The backend is [AmungaLucas/beacon_of_hope](https://github.com/AmungaLucas/beacon_of_hope), the dashboard is [AmungaLucas/beacon-of-hope-dashboard](https://github.com/AmungaLucas/beacon-of-hope-dashboard), and the shared parser ships inside this repository as `shared/`.

## Run on your phone

Install Node.js 24 LTS and the current Expo Go app on Android. In the project root:

```sh
npm install
npm start
```

Connect the computer and phone to the same Wi-Fi, then scan the terminal QR code with Expo Go. Allow Node.js through the computer's firewall on your private network. If LAN discovery fails, try `npm start -- --tunnel` (Expo may ask to install its tunnel helper). Use `npm start -- --clear` after changing Bible imports or environment settings. Development on a physical Android phone does not require Android Studio.

The app opens in Expo Go without running the API: daily devotionals, Bible reading, and the local notebook all work offline.

## Offline Bible library

A fresh clone includes the full **World English Bible (WEB)**, **King James Version
(KJV)** and **Biblica® Open Kiswahili (Neno / ONEN)** — 66 books and 1,189
chapters each, all 93,303 verses. Native apps ship them as a prebuilt SQLite
database (`assets/bibles/bible.db`) that is copied once and read with native
SQL queries; web reads the chunked JSON pack (`assets/bibles/offline.pack`).
No account, API key, JSON parse or first-time network download is needed to
read them (see docs/BIBLE-IMPORT.md). The small development sample is used
only when `BHOPE_BIBLE_MODE=sample` is explicitly selected.

Native startup never parses verse data in JavaScript: the bundled database is
installed from the app asset (instantly, from the binary, in development and
production builds; once per install in Expo Go) and verified against its row
counts, so "Preparing your offline library…" takes seconds. The KJV text is
generated from the public-domain Beblia XML export; WEB and ONEN keep their
pinned publisher exports.

Translation IDs (`web`, `onen`) are separate from interface languages (`en`,
`sw`). Scripture popups, search, range selection and devotional/journey
readings resolve the same local editions. Existing notebook and saved-verse
records are preserved when the Bible tables update. Saved text from a removed
edition keeps its original wording.

After pulling this fix, stop Metro and restart with a cleared cache:

```sh
npm ci
npx expo start --clear
```

For a standalone build, the open texts are in the Android bundle from the
first launch. Expo Go still needs to load the development bundle from Metro;
keep the computer and phone connected to the same Wi-Fi while testing with
internet access disabled. Once the app is open, reading does not call the API.

NIV, Amplified (AMP) and New Living Translation (NLT) use the online API and
are not bundled in the offline pack. They require provisioned server access.
See [docs/BIBLE-IMPORT.md](docs/BIBLE-IMPORT.md) for reproducible imports,
source checksums and offline verification, and
[docs/BIBLE-LICENSES.md](docs/BIBLE-LICENSES.md) for attribution.

## Connect the app to the API

The mobile app connects to the hosted API by default (`https://beacon.jobready.co.ke/api/v1`), even when `EXPO_PUBLIC_API_URL` is missing or blank. Registration and sign-in are available without creating a `.env` file.

To use a different API — for example the local `bhope-api` dev server — create `.env` in this repo root using `.env.example` as a guide:

```dotenv
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:4000/api/v1
```

Restart Expo. `localhost` on a physical phone points to the phone, so use the computer's Wi-Fi IPv4 address. Local HTTP is for development; production uses HTTPS. The optional web preview uses the API's CORS allowlist. `npm run mobile:connect` rewrites the hosted-API default in `.env` while preserving other private settings.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` / `npm run android` / `npm run ios` / `npm run web` | Expo dev server and platform targets |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | `expo lint` |
| `npm test` | Mobile unit tests (`test/*.test.cjs`) and shared parser tests (`shared/test/*.test.mjs`) |
| `npm run editor:build` | Regenerate `src/lib/editor-runtime.generated.ts` from `shared/src/editor-runtime.js` (Hermes does not preserve function source at runtime) |
| `npm run bible:import -- /path/to/extracted-sources` | Rebuild the pinned open Bible pack (web) from publisher VPL files |
| `npm run bible:db -- /path/to/Beblia/EnglishKJBible.xml` | Rebuild the prebuilt native Bible database (`bible.db` + `bible-meta.json`) |
| `npm run mobile:connect` | Point `.env` at the hosted API, preserving other settings |
| `npm run format` | Prettier |

`typescript` is a dev dependency because the unit tests transpile `src/lib/*.ts` on the fly with Node's built-in type stripping.

## Project layout

```text
App.tsx, index.ts     Expo entry and root component
app.json              Expo configuration (bundle id ke.co.billucsolutions.beaconofhope)
assets/, src/         App source: navigation, screens, editor, SQLite storage
config/               prepare-bible.cjs (Metro bible payload resolution), bible-meta.json
test/                 Node unit tests (API client, polling, Metro config, shipped Bible database and SQLite storage)
scripts/              editor:build, bible:import, bible:db, mobile:connect helpers
shared/               Book names, reference parser, devotional content, types
docs/                 Architecture, mobile↔API contract, AI access, giving, version notes
```

Daily devotionals, the Bible, and the notebook remain free. The notebook is device-local; SecureStore protects the native session token. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/MOBILE-API.md](docs/MOBILE-API.md), [docs/AI_ACCESS.md](docs/AI_ACCESS.md), and [docs/GIVING.md](docs/GIVING.md).
