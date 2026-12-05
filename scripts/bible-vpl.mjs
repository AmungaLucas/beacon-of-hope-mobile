import { books } from '../shared/src/index.js';

// BibleWorks VPL uses several older book codes. Accept its codes and USFM
// equivalents, always mapping back to the app's existing canonical IDs.
const codes =
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SOL ISA JER LAM EZE DAN HOS JOE AMO OBA JON MIC NAH HAB ZEP HAG ZEC MAL MAT MAR LUK JOH ACT ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB JAM 1PE 2PE 1JO 2JO 3JO JUD REV'.split(
    ' ',
  );
const bookIds = new Map(codes.map((code, index) => [code, index + 1]));
for (const [alias, code] of Object.entries({
  SNG: 'SOL',
  EZK: 'EZE',
  JOL: 'JOE',
  NAM: 'NAH',
  MRK: 'MAR',
  JHN: 'JOH',
  PHP: 'PHI',
  JAS: 'JAM',
  '1JN': '1JO',
  '2JN': '2JO',
  '3JN': '3JO',
})) {
  bookIds.set(alias, bookIds.get(code));
}

export function parseVpl(text, version) {
  const verses = [];
  const omitted = [];
  const seen = new Set();
  for (const [index, line] of text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim()) continue;
    const match = /^([1-3]?[A-Z]{2,3}) (\d+):(\d+)(?:[ \t](.*))?$/.exec(line);
    if (!match) throw new Error(`Invalid VPL reference on line ${index + 1}.`);
    const [, code, chapterValue, verseValue, body = ''] = match;
    const bookId = bookIds.get(code);
    const metadata = books.find((book) => book.id === bookId);
    const chapter = Number(chapterValue);
    const verse = Number(verseValue);
    if (!metadata || chapter < 1 || chapter > metadata.chapters || verse < 1 || verse > 200)
      throw new Error(`Invalid canonical reference ${code} ${chapterValue}:${verseValue}.`);
    const key = `${bookId}:${chapter}:${verse}`;
    if (seen.has(key)) throw new Error(`Duplicate verse ${key}.`);
    seen.add(key);
    if (!body.trim()) {
      // Preserve the edition's numbering. An intentionally blank source verse
      // is recorded, never filled with words from another translation.
      omitted.push({ bookId, chapter, verse });
      continue;
    }
    if (/<[^>]*>/.test(body)) throw new Error(`Unexpected markup in ${key}.`);
    verses.push({ version, bookId, chapter, verse, text: body.trim() });
  }
  return { verses, omitted };
}

export function validateCanon(verses) {
  const found = new Set(verses.map((verse) => `${verse.bookId}:${verse.chapter}`));
  for (const book of books) {
    for (let chapter = 1; chapter <= book.chapters; chapter++) {
      if (!found.has(`${book.id}:${chapter}`))
        throw new Error(`Incomplete Bible: missing ${book.en} ${chapter}.`);
    }
  }
  return { books: books.length, chapters: found.size, verses: verses.length };
}
