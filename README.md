# Beacon of Hope · Mobile (Expo)

An Android-first Christian devotional app with an offline Bible reader and a Scripture-aware notebook, built with **Expo SDK 58**, React Native, and TypeScript. This is the standalone mobile app repo, split out of the [bhope monorepo](https://github.com/amungadev-ai/bhope) (the backend lives in `bhope-api`, the editor/admin console in `bhope-dashboard`; the shared parser ships inside this repo as `shared/`).

## Run on your phone

Install Node.js 24 LTS and the current Expo Go app on Android. In the project root:

```sh
npm install
npm start
```

Connect the computer and phone to the same Wi-Fi, then scan the terminal QR code with Expo Go. Allow Node.js through the computer's firewall on your private network. If LAN discovery fails, try `npm start -- --tunnel` (Expo may ask to install its tunnel helper). Use `npm start -- --clear` after changing Bible imports or environment settings. Development on a physical Android phone does not require Android Studio.

The app opens in Expo Go without running the API: daily devotionals, Bible reading, and the local notebook all work offline.

## Load your complete NIV and Swahili Bibles

The repo includes a small development Bible sample (`shared/src/bible.demo.json`) so a fresh clone runs immediately. The English sample is KJV; Swahili development renderings are clearly labelled and **are not SRUV**.

For the ready-to-install Bible pack supplied with the 0.6 update, extract `bhope-full-bibles.zip` into the repository root. It places the complete library at `.local/bible.json`; restart Expo with a cleared cache.

Alternatively, keep the original uploaded XML files on your computer, then run from the repository root:

```sh
npm run bible:import -- --english "/path/to/EnglishNIVBible.xml" --swahili "/path/to/SwahiliBible.xml"
npm start -- --clear
```

On Windows, supply your own quoted paths, for example `"C:\Users\YourName\Downloads\EnglishNIVBible.xml"`.

The importer validates XML, rejects custom entities, checks reference ranges and duplicates, preserves the translation's own verse numbering, and writes `.local/bible.json`. The supplied files were tested: **31,102 verses per language, 66 books per language**. At Metro startup, the generated library is copied into the Git-ignored `assets/private-bible/` folder and resolved normally inside this project (`config/prepare-bible.cjs` + `metro.config.js`). The app automatically bundles the local library and prepares its SQLite database on first launch; importing a new library preserves notebook entries and bookmarks.

Full Bible texts, generated imports, environment files, and databases are excluded from Git. Confirm the appropriate edition and publisher permissions before distributing a build containing licensed translations. NIV AI use requires specific permission from Biblica: https://www.biblica.com/permissions/ . The uploaded Swahili file identifies itself as SRUV, © 2005 Bible Society of Kenya and Bible Society of Tanzania.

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
| `npm run bible:import` | Import full Bible XML files into `.local/bible.json` |
| `npm run mobile:connect` | Point `.env` at the hosted API, preserving other settings |
| `npm run format` | Prettier |

`typescript` is a dev dependency because the unit tests transpile `src/lib/*.ts` on the fly with Node's built-in type stripping.

## Project layout

```text
App.tsx, index.ts     Expo entry and root component
app.json              Expo configuration (bundle id ke.co.billucsolutions.beaconofhope)
assets/, src/         App source: navigation, screens, editor, SQLite storage
config/               prepare-bible.cjs (Metro bible-data resolution)
test/                 Node unit tests (API client, polling, Metro config)
scripts/              editor:build, bible:import, mobile:connect helpers
shared/               Book names, reference parser, devotional content, types
docs/                 Architecture, mobile↔API contract, AI access, giving, version notes
```

Daily devotionals, the Bible, and the notebook remain free. The notebook is device-local; SecureStore protects the native session token. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/MOBILE-API.md](docs/MOBILE-API.md), [docs/AI_ACCESS.md](docs/AI_ACCESS.md), and [docs/GIVING.md](docs/GIVING.md).
