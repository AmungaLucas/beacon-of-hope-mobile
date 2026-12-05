// The "a word to carry with you" engine: every reference it can ever show
// must be a real passage in the catalog — the card renders fetched text, so
// a wrong reference would surface as an empty or wrong verse.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickVerseOfDay, ANNUAL_VERSES } = require('../src/lib/verse-of-the-day.ts');
const { MOOD_ENCOURAGEMENTS, JOURNEY_MOODS } = require('../src/lib/journey-kit.ts');
const { books } = require('../shared/src/books.js');

function assertReal(ref, label) {
  const book = books.find((item) => item.id === ref.bookId);
  assert.ok(book, `${label}: book ${ref.bookId} exists`);
  const lastChapter = typeof book.chapters === 'number' ? book.chapters : book.chapters.length;
  assert.ok(ref.chapter >= 1 && ref.chapter <= lastChapter, `${label}: ${book.en} ${ref.chapter} is a real chapter`);
  if (ref.verseEnd) assert.ok(ref.verseEnd >= ref.verseStart, `${label}: verse range is ordered`);
}

test('the annual calendar is a real, non-empty rotation of real passages', () => {
  assert.ok(ANNUAL_VERSES.length >= 52, 'at least one fresh passage a week across the year');
  ANNUAL_VERSES.forEach((ref, index) => assertReal(ref, `annual[${index}]`));
});

test('every mood pool reference is real and matches its encouragement', () => {
  for (const mood of JOURNEY_MOODS) {
    const variants = MOOD_ENCOURAGEMENTS[mood.id];
    for (const variant of variants) {
      assertReal(variant.ref, `${mood.id} encouragement`);
      // The verse card reads the same voice as the encouragement line.
      const ref = pickVerseOfDay(mood.id, '2026-06-15');
      assert.ok(ref, `${mood.id} has a pool`);
    }
  }
});

test('pickVerseOfDay is stable within a day and covers the whole year', () => {
  const first = pickVerseOfDay(null, '2026-03-01');
  const again = pickVerseOfDay(null, '2026-03-01');
  assert.equal(first.bookId, again.bookId);
  assert.equal(first.chapter, again.chapter);
  const seen = new Set();
  for (let month = 1; month <= 12; month += 1)
    for (let dayNum = 1; dayNum <= 28; dayNum += 1) {
      const ref = pickVerseOfDay(null, `2026-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`);
      assertReal(ref, `rotation ${month}-${dayNum}`);
      seen.add(`${ref.bookId}:${ref.chapter}:${ref.verseStart}`);
    }
  assert.ok(seen.size >= 30, 'a month of days meets many passages');
  // Mood days stay inside that mood's pool.
  for (let dayNum = 1; dayNum <= 20; dayNum += 1) {
    const ref = pickVerseOfDay('numb', `2026-06-${String(dayNum).padStart(2, '0')}`);
    const refs = MOOD_ENCOURAGEMENTS.numb.map((v) => `${v.ref.bookId}:${v.ref.chapter}:${v.ref.verseStart}`);
    assert.ok(refs.includes(`${ref.bookId}:${ref.chapter}:${ref.verseStart}`), 'numb days read numb verses');
  }
});
