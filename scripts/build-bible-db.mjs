// Build the native offline Bible as a prebuilt SQLite database.
//
// Why a .db asset instead of the JSON pack: the pack is fetched and JSON.parsed
// on the JS thread, then imported row-by-row into SQLite before the app can
// report itself ready — minutes of "Preparing your offline library…" on slow
// connections/phones. A prebuilt database is copied once and opened natively.
//
// Sources: KJV from the Beblia public-domain XML export (user-requested), WEB
// and Open Kiswahili (Neno) from the committed offline.pack (pinned publisher
// exports, unchanged). Web keeps the JSON pack; this file is native-only.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import { DatabaseSync } from 'node:sqlite';
import { unpackOfflineBible } from '../config/offline-pack.cjs';
import { validateCanon } from './bible-vpl.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const packPath = path.join(projectRoot, 'assets/bibles/offline.pack');
const xmlPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(projectRoot, '../upstream/beblia-bible/EnglishKJBible.xml');
const dbPath = path.join(projectRoot, 'assets/bibles/bible.db');
const metaPath = path.join(projectRoot, 'config/bible-meta.json');

const config = JSON.parse(readFileSync(path.join(projectRoot, 'config/offline-bibles.json'), 'utf8'));
const pack = unpackOfflineBible(JSON.parse(readFileSync(packPath, 'utf8')));

// --- KJV from the Beblia XML export -----------------------------------------
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseTagValue: false,
  trimValues: false,
});
const tree = parser.parse(readFileSync(xmlPath, 'utf8'));
const translation = tree.bible?.translation;
const status = tree.bible?.status;
if (!/KJV/i.test(String(translation ?? '')) || !/public domain/i.test(String(status ?? '')))
  throw new Error(`Unexpected XML source: ${translation} (${status}). Expecting the public-domain KJV.`);
const kjvVerses = [];
for (const testament of [tree.bible.testament].flat()) {
  for (const book of [testament.book].flat()) {
    const bookId = Number(book.number);
    if (!Number.isInteger(bookId) || bookId < 1 || bookId > 66)
      throw new Error(`XML book number out of range: ${book.number}`);
    for (const chapter of [book.chapter].flat()) {
      const chapterNumber = Number(chapter.number);
      for (const verse of [chapter.verse].flat()) {
        const text = String(verse['#text'] ?? '').replace(/\s+/g, ' ').trim();
        if (!text) throw new Error(`Empty verse at book ${bookId} ${chapterNumber}: ${verse.number}`);
        kjvVerses.push({
          version: 'kjv',
          bookId,
          chapter: chapterNumber,
          verse: Number(verse.number),
          text,
        });
      }
    }
  }
}
const kjvCanon = validateCanon(kjvVerses);
console.log(
  `KJV (Beblia): ${kjvCanon.books} books, ${kjvCanon.chapters} chapters, ${kjvCanon.verses} verses.`,
);

// Sanity: the Beblia KJV must agree with the previously shipped KJV on a few
// well-known verses (numbering and text family) before we replace it. The
// eBible.org export marks paragraph starts with a leading pilcrow (¶); that is
// a typographical marker, not scripture wording, so it is stripped before
// comparing — the Beblia text ships without it.
const normalizeKjv = (text) => text.replace(/^¶\s*/, '').replace(/\s+/g, ' ').trim();
const packKjv = new Map(
  pack.verses
    .filter((verse) => verse.version === 'kjv')
    .map((verse) => [`${verse.bookId}:${verse.chapter}:${verse.verse}`, normalizeKjv(verse.text)]),
);
for (const ref of ['19:23:1', '43:1:1', '43:3:16', '1:1:1', '66:1:1']) {
  const [bookId, chapter, verse] = ref.split(':');
  const xmlVerse = kjvVerses.find(
    (item) => item.bookId === +bookId && item.chapter === +chapter && item.verse === +verse,
  );
  if (!xmlVerse || !packKjv.has(ref))
    throw new Error(`Reference check failed: KJV ${ref} missing from a source.`);
  const expected = packKjv.get(ref);
  const actual = normalizeKjv(xmlVerse.text);
  const similarity =
    [...actual].filter((ch, index) => ch === expected[index]).length /
    Math.max(actual.length, 1);
  if (similarity < 0.5)
    throw new Error(
      `KJV ${ref} differs between Beblia XML and the shipped pack:\n  XML:  ${actual}\n  pack: ${expected}`,
    );
}
console.log('KJV spot-checks against the shipped pack: OK.');

// --- Assemble the database ---------------------------------------------------
const versions = config.sources.map(
  ({ archiveUrl, archiveSha256, textFile, textSha256, sourceVersion, format, ...metadata }) => ({
    ...metadata,
    source: 'offline',
  }),
);
const kjvMeta = versions.find((version) => version.id === 'kjv');
kjvMeta.copyright = `King James Version, standardized text of 1769. Public domain outside the United Kingdom; UK printing rights are subject to royal letters patent. XML source: https://github.com/Beblia/Holy-Bible-XML-Format (EnglishKJBible.xml, public domain). Scripture wording is unchanged; typographical paragraph markers (¶) present in the previous export are omitted.`;
kjvMeta.sourceUrl = 'https://github.com/Beblia/Holy-Bible-XML-Format';

const versesByVersion = {
  kjv: kjvVerses,
  web: pack.verses.filter((verse) => verse.version === 'web'),
  onen: pack.verses.filter((verse) => verse.version === 'onen'),
};
for (const version of versions)
  if (!versesByVersion[version.id]?.length)
    throw new Error(`No verses assembled for ${version.id}.`);

const fingerprintInput = versions.map((version) => {
  const hash = createHash('sha256');
  for (const verse of versesByVersion[version.id]) hash.update(`${verse.bookId}|${verse.chapter}|${verse.verse}|${verse.text}\n`);
  return { id: version.id, textSha256: hash.digest('hex') };
});
const fingerprint =
  'bhope-sqlite-v1-' +
  createHash('sha256')
    .update(JSON.stringify({ versions: fingerprintInput, schema: 1 }))
    .digest('hex')
    .slice(0, 32);

new DatabaseSync(dbPath).close(); // truncate any previous build
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode = DELETE;
CREATE TABLE versions (id TEXT PRIMARY KEY, language TEXT NOT NULL, name TEXT NOT NULL, abbreviation TEXT NOT NULL, copyright TEXT NOT NULL, source TEXT NOT NULL, source_url TEXT, license_url TEXT);
CREATE TABLE verses (version TEXT NOT NULL, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (version, book_id, chapter, verse));`);
db.exec('BEGIN');
for (const version of versions)
  db.prepare(
    'INSERT INTO versions (id, language, name, abbreviation, copyright, source, source_url, license_url) VALUES (?,?,?,?,?,?,?,?)',
  ).run(
    version.id,
    version.language,
    version.name,
    version.abbreviation,
    version.copyright,
    version.source,
    version.sourceUrl ?? null,
    version.licenseUrl ?? null,
  );
const insert = db.prepare('INSERT INTO verses (version, book_id, chapter, verse, text) VALUES (?,?,?,?,?)');
for (const version of versions)
  for (const verse of versesByVersion[version.id])
    insert.run(verse.version, verse.bookId, verse.chapter, verse.verse, verse.text);
db.exec('COMMIT');
db.exec('PRAGMA optimize; VACUUM;');
const counts = Object.fromEntries(
  versions.map((version) => {
    const total = db.prepare('SELECT COUNT(*) AS total FROM verses WHERE version = ?').get(version.id).total;
    if (versesByVersion[version.id].length !== total)
      throw new Error(`Row count mismatch for ${version.id}: ${total} vs ${versesByVersion[version.id].length}.`);
    return [version.id, total];
  }),
);
db.close();

const coverage = {
  kjv: kjvCanon,
  web: validateCanon(versesByVersion.web),
  onen: validateCanon(versesByVersion.onen),
};
const meta = {
  fingerprint,
  totalVerses: Object.values(counts).reduce((sum, total) => sum + total, 0),
  counts,
  coverage,
  versions,
};
writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
console.log(`bible.db: ${meta.totalVerses} verses (${JSON.stringify(counts)}), fingerprint ${fingerprint}`);
console.log(`bible-meta.json written; db size ${(readFileSync(dbPath).length / 1024 / 1024).toFixed(1)} MB.`);
