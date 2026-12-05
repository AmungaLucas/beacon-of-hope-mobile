# Play Store Deployment — Beacon of Hope

The app ships as an Android App Bundle through EAS Build. Everything below
assumes the mobile repo (`beacon-of-hope-mobile`) and the API repo
(`beacon_of_hope`). Version 0.7.0 / versionCode 1 is the first release
candidate; the config in `app.json` + `eas.json` is already in place.

## 0. What is already done

| Item | State |
| --- | --- |
| Package name | `ke.co.billucsolutions.beaconofhope` (matches iOS bundle id) |
| Version / versionCode | 0.7.0 / 1 (EAS auto-increments versionCode from here) |
| App icon (1024²) + adaptive icon | `assets/icon.png`, forest background `#214D3B` |
| Splash | `assets/splash-icon.png` on `#214D3B` |
| Store icon (512²) | `assets/play-store-icon.png` |
| Feature graphic (1024×500) | `assets/play-feature-graphic.png` |
| EAS profiles | `eas.json`: `development`, `preview` (apk, internal), `production` (aab) |
| Account deletion | In-app (Account screen) + `DELETE /api/v1/auth/me` — verified by the smoke test |
| Permissions | INTERNET only (no camera/location/storage requests) |

## 1. One-time setup (you, once)

1. **Google Play Console** — create the developer account (one-time $25 fee).
2. **Expo account + CLI** — `npm i -g eas-cli && eas login`, then in this repo
   `eas init` (writes the real `extra.eas.projectId` into `app.json`).
3. **Signing** — let EAS manage it: `eas credentials -p android` → create a new
   Android Keystore. Keep the Play App Signing key Google generates.
4. **Play API access for `eas submit`** — Play Console → Setup → API access:
   create a service account, download the JSON key, then `eas submit -p android
   --latest --non-interactive` picks it up on first run (or pass
   `--service-account-json-file`).

## 2. Build and release

```bash
# Internal testing build (apk, installs directly on phones):
eas build -p android --profile preview

# Production candidate (aab, auto-increments versionCode):
eas build -p android --profile production

# Push to the Play internal testing track:
eas submit -p android --latest
```

Release ladder: **internal testing** (a few testers, same-day availability) →
**closed testing** (invite list; run here for at least a few days — Play's
pre-launch report populates) → **production** (staged rollout, start at 20%).

Before each production release, run the backend contract smoke against the
live API (from the API repo):

```bash
BASE_URL=https://beacon.jobready.co.ke/api/v1 node scripts/smoke-contract.mjs
```

16 checks must pass — they cover exactly the endpoints the app calls:
health, config, devotionals, inspirations, register → session → status →
mood → complete → streak → journal → export → passage → thoughts → and the
account-deletion path Google requires.

## 3. Store listing (copy ready to paste)

- **App name:** `Beacon of Hope — Devotional`
- **Short description (80):** A quiet daily sanctuary: Scripture, reflection,
  prayer, community and a gentle streak.
- **Category:** Books & Reference · **Tags:** Devotionals, Bible, Prayer
- **Content rating:** Everyone (questionnaire: no violence, no gambling, no
  user-generated sharing beyond community text with moderation — the studio
  moderates thoughts; answer "users can interact" + "reporting available").
- **Ads:** none. **In-app purchases:** none (giving is free-will via M-Pesa/
  Paystack, not a store purchase — do not declare IAP).
- **Full description (EN):**

  > Beacon of Hope is a quiet daily sanctuary for your faith. Each morning
  > brings a short devotional: Scripture, a reflection, a question to carry
  > and a prayer. Check in with your heart in one tap — every feeling is
  > welcome, and nobody sees it but you. Keep a gentle streak with grace: miss
  > a day and your place is kept. Write your journal privately, export it any
  > time, and grow through milestones that celebrate faithfulness, not
  > perfection. Read the Bible offline (full text bundled), share thoughts on
  > verses with a moderated community, and give toward the ministry through
  > M-Pesa or Paystack. English and Kiswahili throughout.

  Swahili version (use as localised listing):

  > Beacon of Hope ni kiteo tulivu cha kila siku kwa imani yako. Kila siku
  > kuna tafakari fupi: Neno, ufafanuzi, swali la moyo na maombi. Hakiki moyo
  > wako kwa bofya moja — kila hisia zimekaribishwa, wewe mwenyewe tu huona.
  > Safari yako ina neema: ukikosa siku, nafasi yako inashikiliwa. Andika
  > daftari yako kwa faragha, somu Biblia bila mtandao, na shiriki mawazo ya
  > imani na jamaa. Kiswahili na Kiingereza kwa pamoja.

- **Screenshots to capture (phone, 1080×1920+):** Today screen, the journey
  word step, the celebration screen, month calendar, Bible reader,
  verse-thoughts community, giving screen. Feature graphic:
  `assets/play-feature-graphic.png`.

## 4. Data safety form (Play Console answers)

| Question | Answer |
| --- | --- |
| Data collected | Name, email (account); mood check-ins, journal text, community thoughts (user content, synced to the member's own account) |
| Collected for | App functionality; account management |
| Shared with third parties | No |
| Encryption in transit | Yes (HTTPS only) |
| Users can request deletion | Yes — in-app "Delete account…" (Account screen) erases server data; donation payment records are retained for finance but detached from the person |
| Data safety of journal/mood | Private to the signed-in member; community thoughts are visible to other members and moderated in the studio |

## 5. Remaining actions before submission (owner: you)

1. **Privacy policy URL** — required by Play. Host a short policy page (what
   the Data safety table above says, plus contact email). Play rejects
   submissions without a working link.
2. **Set `CORS_ORIGINS` in production** — the API currently defaults to
   allowing any web origin. Set it to your dashboard origin(s) in the server
   environment (see the API repo's DEPLOY.md) — verified by the smoke test's
   warning line.
3. **Configure the Bible upstream key** (`API_BIBLE_*` env) on the server so
   members get the licensed online translations; the offline pack covers
   readers either way.
4. **Publish content** — schedule devotionals from the studio
   (`https://beacon.jobready.co.ke/admin`) so the home screen is alive on
   day one; the app carries bundled seed devotionals meanwhile.
5. **`eas init`** so builds carry the real project id.
6. **Testers** — add 5–10 internal testers, walk the full journey once
   (check-in → word → journal → prayer → complete) on a real device.

## 6. Versioning policy

- Display version (`version` in `app.json`): bump per release
  (0.7.0 → 0.7.1 …). Patch = fixes, minor = features.
- `versionCode`: never edit by hand — `autoIncrement: true` in the
  `production` profile owns it (EAS tracks it remotely).
- After any contract change on the API, re-run the smoke script before
  submitting a build.
