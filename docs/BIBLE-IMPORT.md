# Importing the real Bibles (NIV English + SRUV Swahili)

The app bundles its Bible text locally (`assets/private-bible/bible.json`, git‑ignored —
copyrighted text must not be committed). When that file is absent, Metro falls back to
`shared/src/bible.demo.json` and the app shows a "sample" banner.

## One-time import

```bash
node scripts/import-bible-xml.cjs /path/to/EnglishNIVBible.xml /path/to/SwahiliBible.xml
```

The script:

- parses both XMLs into the bundled schema (`versions: en/sw`, flat `verses[]`),
- validates the full canon: **66 books, 1,189 chapters, 31,102 verses per translation**,
- spot-checks Genesis 1:1 and John 3:16 in both languages,
- writes `.local/bible.json` (mode 600) and copies it to `assets/private-bible/bible.json`
  via `config/prepare-bible.cjs` — the same placement Metro performs on `expo start`.

Fingerprint of the current import: `bhope-niv-sruv-9f3cedb2d537`.

## After importing

```bash
npx expo start --clear
```

The app replaces its local SQLite content when it sees the new fingerprint, then the
Bible tab reads real NIV / SRUV text with no "sample" banner (see
`src/screens/bible.tsx` and `src/components/scripture-sheet.tsx`).

## Why not commit the JSON?

NIV and SRUV are copyrighted. Keep `assets/private-bible/` and `.local/` out of git
(both are already in `.gitignore`) and distribute the text file separately inside the team.
