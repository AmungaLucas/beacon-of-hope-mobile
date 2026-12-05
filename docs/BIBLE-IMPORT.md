# Complete offline Bible packs

The production/default pack is committed at `assets/bibles/offline.pack`.
A plain clone and a normal Expo/EAS build include all three complete open editions.
Metro resolves `assets/bibles/offline.pack` as a plain asset within the mobile project root; the app fetches and JSON-parses it at runtime. The
loader assembles the JSON's `verseChunks` into the normal `BibleData.verses`
array at runtime. Each literal has at most 16,000 verses: a single literal
containing all 93,303 rows can trigger an out-of-bounds store in older Hermes
builds ([upstream issue](https://github.com/meta/hermes/issues/2238)). No wording,
ordering, attribution or import fingerprint changes with this packaging fix. A missing
or invalid pack fails the build instead of silently shipping a sample.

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
| KJV | Pinned upstream KJV import | 31,102 | 66 | 1,189 |
| ONEN | swhonen_vpl.txt | 31,103 | 66 | 1,189 |

Counts follow the source edition. WEB contains five intentionally empty source
references; these are recorded in `coverage.web.omitted`. Their wording is
never supplied from another translation and later verses are not renumbered.
Verse-count parity between translations is not required.

## Rebuild the open pack

Download the WEB and Neno publisher archives linked in the manifest and
extract their `*_vpl.txt` files to a local directory. KJV retains the existing
upstream import pinned to commit `43018c5`; download the source JSON at its
manifest URL as `kjv-source.json` into the same directory. The importer selects
only its English KJV rows. Archives and raw inputs need not be committed. To rebuild from that directory:

```sh
npm run bible:import -- /path/to/extracted-sources
```

The script checks the pinned text checksums, rejects duplicate/invalid
references, validates all 66 books and 1,189 chapters for each edition, and
regenerates `assets/bibles/offline.pack` and the explicit development sample.
It hashes all edition metadata and verse content for the import fingerprint.
Review source/license changes and update the pinned manifest intentionally
before importing a newer publisher export. No network is used by the build
script or the mobile SQLite import.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npx expo export --platform android --output-dir .local/android-bible-check
```

Storage tests use real local SQLite with network access unavailable to the
reader. They cover first installation, restart, incomplete-import repair,
aliases/ranges, literal text search, import rollback and preservation of notes,
preferences and saved text. The shipped-pack test checks all three complete canons,
chunk boundaries and every Song of Solomon chapter in all editions. Online passage tests
use simulated API responses and verify large ranges, whole chapters and
unprovisioned-edition errors without contacting a Bible provider.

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
