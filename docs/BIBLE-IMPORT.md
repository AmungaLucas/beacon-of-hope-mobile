# Complete offline Bible packs

The offline library ships as two payloads, both committed and validated at
Metro boot by `config/prepare-bible.cjs`:

- **Native (iOS/Android)** — `assets/bibles/bible.db`, a prebuilt SQLite
  database described by `config/bible-meta.json`. The app copies the asset
  into the SQLite directory once (fingerprint-gated), opens it and reads it
  with native SQL queries. No JSON parse, no verse import loop: startup is
  fast even on low-end phones, and in development/production builds the asset
  is embedded in the binary, so no download is ever needed.
- **Web** — `assets/bibles/offline.pack`, the chunked JSON pack fetched and
  JSON-parsed at runtime. The loader assembles the `verseChunks` into the
  normal `BibleData.verses` array; each literal has at most 16,000 verses
  because a single literal containing all 93,303 rows can trigger an
  out-of-bounds store in older Hermes builds
  ([upstream issue](https://github.com/meta/hermes/issues/2238)).

A missing or invalid payload fails the build instead of silently shipping a
sample.

The former `.local/bible.json` override is ignored. The old private NIV/SRUV
asset and private XML import scripts have been removed from the current tree.
Existing user notes, bookmarks, preferences and the database name
`beacon-of-hope.db` are preserved. Only the Bible verse table is refreshed.

## Pinned source exports

The publisher URLs, SHA-256 checksums, languages and license notices are in
`config/offline-bibles.json`. The current sources were retrieved on
4 December 2026:

| Edition | Publisher export | Readable verses | Books | Chapters |
| --- | --- | ---: | ---: | ---: |
| WEB | engwebp_vpl.txt | 31,098 | 66 | 1,189 |
| KJV | Beblia XML export (EnglishKJBible.xml, public domain) | 31,102 | 66 | 1,189 |
| ONEN | swhonen_vpl.txt | 31,103 | 66 | 1,189 |

Counts follow the source edition. WEB contains five intentionally empty source
references; these are recorded in `coverage.web.omitted`. Their wording is
never supplied from another translation and later verses are not renumbered.
Verse-count parity between translations is not required.

## Rebuild the open pack and the native database

Download the WEB and Neno publisher archives linked in the manifest and
extract their `*_vpl.txt` files to a local directory. The web pack rebuilds
from that directory:

```sh
npm run bible:import -- /path/to/extracted-sources
```

The script checks the pinned text checksums, rejects duplicate/invalid
references, validates all 66 books and 1,189 chapters for each edition, and
regenerates `assets/bibles/offline.pack` and the explicit development sample.

The native database rebuilds from the Beblia XML export (KJV) plus the
committed pack (WEB/ONEN verse rows):

```sh
git clone --depth 1 https://github.com/Beblia/Holy-Bible-XML-Format.git ../upstream/beblia-bible
npm run bible:db
```

`scripts/build-bible-db.mjs` parses `EnglishKJBible.xml`, cross-checks its
KJV text against the shipped pack on well-known verses (the eBible ¶ paragraph
markers are stripped as typographical, not scripture wording), validates all
66 books and 1,189 chapters, and regenerates `assets/bibles/bible.db` plus
`config/bible-meta.json` (fingerprint, per-edition row counts, coverage).

It hashes all edition metadata and verse content for the import fingerprint.
Review source/license changes and update the pinned manifest intentionally
before importing a newer publisher export. No network is used by the build
scripts or the mobile storage layer.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npx expo export --platform android --output-dir .local/android-bible-check
```

Storage tests use real local SQLite with network access unavailable to the
reader. They cover first installation, restart, fingerprint refresh, damaged-or-
short-database repair, aliases/ranges, literal text search, install rollback
and preservation of notes, preferences and saved text. The shipped-library test
opens the committed `bible.db`, checks all three complete canons, every Song of
Solomon chapter in all editions, and Genesis-to-Revelation boundaries. Online
passage tests use simulated API responses and verify large ranges, whole
chapters and unprovisioned-edition errors without contacting a Bible provider.

On the phone, pull the update and restart Metro with `npx expo start --clear`.
Check Genesis 1, Psalm 119, John 1:1–10 and Revelation 22 in both languages,
then switch between the reader, a detected note reference and saved verses.

For a standalone app, enable airplane mode before its first launch. For Expo
Go, first load the development app from Metro; disable internet while keeping
local Wi-Fi to Metro if it needs to reload. These open editions need no server
or account. Full text of NIV, Amplified and NLT remains outside this offline pack.


## Online editions

The App NIV, Amplified and NLT selections are preserved. These use the
server's `/api/v1/bible/passage` endpoint and require the edition to be enabled
for the server's provider account. The app never substitutes another
translation's wording when an online edition is unavailable.
Online reads request only the selected passage in windows of at most 40
verses. A previously cached single verse cannot truncate a whole chapter.
Word searches use the offline texts; online searches accept Scripture
references. Licensed online text is not bulk-downloaded into the offline pack.
