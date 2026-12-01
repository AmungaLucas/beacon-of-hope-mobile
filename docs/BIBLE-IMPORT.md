# Bible text (NIV English + SRUV Swahili)

The full licensed text lives **in the repository** at
`assets/private-bible/bible.json` — a plain clone already ships both
translations. Licensing: see `docs/BIBLE-LICENSES.md` (NIV © Biblica; SRUV ©
Bible Society of Kenya and Bible Society of Tanzania). Do not redistribute the
file outside the app.

Resolution order (Metro via `config/prepare-bible.cjs`):

1. `.local/bible.json` — developer-local override, git-ignored (used for fresh
   imports before committing);
2. `assets/private-bible/bible.json` — the committed licensed text;
3. `shared/src/bible.demo.json` — public-domain sample, only when 1 and 2 are
   missing.

## Re-importing / updating the text

```bash
node scripts/import-bible-xml.cjs /path/to/EnglishNIVBible.xml /path/to/SwahiliBible.xml
```

The script parses both XMLs, validates the canon (**66 books, 1,189 chapters,
31,102 verses per translation**), spot-checks Genesis 1:1 and John 3:16 in both
languages, writes `.local/bible.json` (mode 600) and copies it to
`assets/private-bible/bible.json`. Commit the result to ship the update.

Fingerprint of the current import: `bhope-niv-sruv-9f3cedb2d537`.

## After pulling or importing

```bash
npx expo start --clear
```

The app detects the new fingerprint on launch and rebuilds its local SQLite
store; the Bible tab then serves real NIV / SRUV text with no "sample" banner
(see `src/screens/bible.tsx`, `src/components/scripture-sheet.tsx`).
