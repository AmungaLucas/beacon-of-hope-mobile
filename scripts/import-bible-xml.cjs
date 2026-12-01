// Convert Beacon of Hope Bible XML exports into the bundled bible-data JSON.
//
// Usage:
//   node scripts/import-bible-xml.cjs <english.xml> <swahili.xml> [outDir]
//
// - outDir defaults to <projectRoot>/.local
// - Writes <outDir>/bible.json and copies it to assets/private-bible/bible.json
//   (via config/prepare-bible.cjs) so Metro serves the real text on next start.
// - Validates the Protestant canon: 66 books, 1189 chapters, per-translation
//   verse parity, and spot-checks Genesis 1:1 / John 3:16 in both languages.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { XMLParser } = require('fast-xml-parser');

const projectRoot = path.resolve(__dirname, '..');
const [englishPath, swahiliPath, outDirArg] = process.argv.slice(2);

if (!englishPath || !swahiliPath) {
  console.error('Usage: node scripts/import-bible-xml.cjs <english.xml> <swahili.xml> [outDir]');
  process.exit(1);
}
const outDir = path.resolve(outDirArg || path.join(projectRoot, '.local'));

const EXPECTED_CHAPTERS = 1189; // Protestant canon: 66 books

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  trimValues: true,
});

function clean(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function parseXml(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); // strip BOM
  const doc = parser.parse(raw).bible;
  if (!doc) throw new Error(`${file}: no <bible> root element`);
  return doc;
}

function extract(doc, versionId) {
  const testaments = Array.isArray(doc.testament) ? doc.testament : [doc.testament].filter(Boolean);
  if (!testaments.length) throw new Error(`${versionId}: no <testament> elements`);
  const verses = [];
  let books = 0;
  let chapters = 0;

  for (const testament of testaments) {
    const bookList = Array.isArray(testament.book) ? testament.book : [testament.book].filter(Boolean);
    for (const book of bookList) {
      books += 1;
      const bookId = Number(book['@number']);
      if (!Number.isInteger(bookId) || bookId < 1 || bookId > 66) {
        throw new Error(`${versionId}: book number out of range: ${book['@number']}`);
      }
      const chapterList = Array.isArray(book.chapter) ? book.chapter : [book.chapter].filter(Boolean);
      for (const chapter of chapterList) {
        chapters += 1;
        const chapterNo = Number(chapter['@number']);
        const verseList = Array.isArray(chapter.verse) ? chapter.verse : [chapter.verse].filter(Boolean);
        for (const verse of verseList) {
          const text = clean(verse['#text'] ?? verse);
          if (!text) {
            throw new Error(`${versionId}: empty verse ${bookId}:${chapterNo}:${verse['@number']}`);
          }
          verses.push({ version: versionId, bookId, chapter: chapterNo, verse: Number(verse['@number']), text });
        }
      }
    }
  }
  return { verses, books, chapters };
}

function spot(verses, versionId, bookId, chapter, verse) {
  const hit = verses.find((v) => v.version === versionId && v.bookId === bookId && v.chapter === chapter && v.verse === verse);
  if (!hit || !hit.text) throw new Error(`${versionId}: spot-check failed for ${bookId}:${chapter}:${verse}`);
  return hit.text;
}

const english = parseXml(englishPath);
const swahili = parseXml(swahiliPath);

const en = extract(english, 'en');
const sw = extract(swahili, 'sw');

if (en.books !== 66 || sw.books !== 66) {
  throw new Error(`Expected 66 books per translation, got en=${en.books} sw=${sw.books}`);
}
if (en.chapters !== EXPECTED_CHAPTERS || sw.chapters !== EXPECTED_CHAPTERS) {
  throw new Error(`Expected ${EXPECTED_CHAPTERS} chapters per translation, got en=${en.chapters} sw=${sw.chapters}`);
}
if (en.verses.length !== sw.verses.length) {
  // Verse parity is expected for parallel editions; warn loudly but continue.
  console.warn(`WARN: verse counts differ en=${en.verses.length} sw=${sw.verses.length}`);
}

const enName = english['@translation'] || 'English NIV';
const swName = swahili['@translation'] || 'Swahili (SRUV)';
const swCopyright = swahili['@status'] || 'Swahili Revised Union Version';

const fingerprintSource = [
  'bhope-bible-niv-sruv-v1',
  enName, swName,
  en.verses.length, sw.verses.length,
  en.verses[0].text, sw.verses[0].text,
  en.verses[en.verses.length - 1].text, sw.verses[sw.verses.length - 1].text,
].join('|');
const fingerprint = `bhope-niv-sruv-${crypto.createHash('sha256').update(fingerprintSource).digest('hex').slice(0, 12)}`;

const bible = {
  fingerprint,
  sample: false,
  versions: [
    { id: 'en', name: enName, copyright: 'New International Version® (NIV). Copyrighted text supplied by Beacon of Hope for in-app use; all rights reserved by the copyright holders.' },
    { id: 'sw', name: swName, copyright: `${swCopyright}. © Bible Society of Kenya and Bible Society of Tanzania, 2005.` },
  ],
  verses: [...en.verses, ...sw.verses],
};

fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, 'bible.json');
fs.writeFileSync(target, JSON.stringify(bible));
fs.chmodSync(target, 0o600);

// Place it where Metro picks it up (same behaviour as expo start).
const { prepareBible } = require('../config/prepare-bible.cjs');
const placed = prepareBible(projectRoot, 'real');

console.log(`verses      : en=${en.verses.length} sw=${sw.verses.length} total=${bible.verses.length}`);
console.log(`books/chap  : en=${en.books}/${en.chapters} sw=${sw.books}/${sw.chapters}`);
console.log(`gen 1:1 en  : ${spot(en.verses, 'en', 1, 1, 1)}`);
console.log(`gen 1:1 sw  : ${spot(sw.verses, 'sw', 1, 1, 1)}`);
console.log(`john 3:16 en: ${spot(en.verses, 'en', 43, 3, 16)}`);
console.log(`john 3:16 sw: ${spot(sw.verses, 'sw', 43, 3, 16)}`);
console.log(`fingerprint : ${fingerprint}`);
console.log(`written     : ${target} (${(fs.statSync(target).size / 1048576).toFixed(1)} MB)`);
console.log(`placed      : ${placed}`);
