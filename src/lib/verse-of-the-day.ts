// The verse card on Today used to be a fixed Psalm 23 line. Now it follows
// the reader and the year: a check-in hands the day to that mood's pool (the
// same six references the "a thought from…" encouragements lean on), and a
// quiet day walks the annual calendar — sixty-four curated passages that
// carry the year, each returning every couple of months in a new season.
// The pick is stable all day and never flickers between renders.
// The explicit .ts extension keeps this module node-testable (type stripping
// resolves real paths); Metro and tsc both accept it.
import { MOOD_ENCOURAGEMENTS, localDay } from './journey-kit.ts';

export interface VerseOfDay {
  bookId: number;
  chapter: number;
  verseStart: number;
  verseEnd?: number;
}

/** The annual calendar: a fixed, curated rotation. The day of the year picks
 *  the passage, so consecutive days read consecutive verses and every verse
 *  returns roughly every two months. */
export const ANNUAL_VERSES: VerseOfDay[] = [
  { bookId: 19, chapter: 23, verseStart: 1, verseEnd: 3 },
  { bookId: 19, chapter: 46, verseStart: 1, verseEnd: 2 },
  { bookId: 19, chapter: 91, verseStart: 1, verseEnd: 2 },
  { bookId: 19, chapter: 121, verseStart: 1, verseEnd: 2 },
  { bookId: 19, chapter: 119, verseStart: 105, verseEnd: 105 },
  { bookId: 19, chapter: 34, verseStart: 8, verseEnd: 8 },
  { bookId: 19, chapter: 37, verseStart: 4, verseEnd: 5 },
  { bookId: 19, chapter: 27, verseStart: 1, verseEnd: 1 },
  { bookId: 19, chapter: 30, verseStart: 5, verseEnd: 5 },
  { bookId: 19, chapter: 118, verseStart: 24, verseEnd: 24 },
  { bookId: 19, chapter: 100, verseStart: 4, verseEnd: 5 },
  { bookId: 19, chapter: 103, verseStart: 2, verseEnd: 2 },
  { bookId: 19, chapter: 139, verseStart: 14, verseEnd: 14 },
  { bookId: 19, chapter: 51, verseStart: 10, verseEnd: 10 },
  { bookId: 19, chapter: 29, verseStart: 11, verseEnd: 11 },
  { bookId: 19, chapter: 31, verseStart: 24, verseEnd: 24 },
  { bookId: 19, chapter: 32, verseStart: 8, verseEnd: 8 },
  { bookId: 19, chapter: 55, verseStart: 22, verseEnd: 22 },
  { bookId: 19, chapter: 68, verseStart: 19, verseEnd: 19 },
  { bookId: 19, chapter: 73, verseStart: 26, verseEnd: 26 },
  { bookId: 19, chapter: 84, verseStart: 11, verseEnd: 11 },
  { bookId: 19, chapter: 119, verseStart: 50, verseEnd: 50 },
  { bookId: 19, chapter: 119, verseStart: 165, verseEnd: 165 },
  { bookId: 19, chapter: 121, verseStart: 7, verseEnd: 8 },
  { bookId: 19, chapter: 126, verseStart: 5, verseEnd: 5 },
  { bookId: 19, chapter: 130, verseStart: 5, verseEnd: 5 },
  { bookId: 19, chapter: 138, verseStart: 8, verseEnd: 8 },
  { bookId: 19, chapter: 143, verseStart: 8, verseEnd: 8 },
  { bookId: 19, chapter: 145, verseStart: 18, verseEnd: 18 },
  { bookId: 19, chapter: 147, verseStart: 3, verseEnd: 3 },
  { bookId: 20, chapter: 3, verseStart: 5, verseEnd: 6 },
  { bookId: 20, chapter: 16, verseStart: 3, verseEnd: 3 },
  { bookId: 20, chapter: 18, verseStart: 10, verseEnd: 10 },
  { bookId: 23, chapter: 26, verseStart: 3, verseEnd: 3 },
  { bookId: 23, chapter: 40, verseStart: 29, verseEnd: 31 },
  { bookId: 24, chapter: 33, verseStart: 3, verseEnd: 3 },
  { bookId: 25, chapter: 3, verseStart: 22, verseEnd: 23 },
  { bookId: 33, chapter: 6, verseStart: 8, verseEnd: 8 },
  { bookId: 40, chapter: 6, verseStart: 33, verseEnd: 34 },
  { bookId: 40, chapter: 11, verseStart: 28, verseEnd: 29 },
  { bookId: 43, chapter: 3, verseStart: 16, verseEnd: 16 },
  { bookId: 43, chapter: 8, verseStart: 12, verseEnd: 12 },
  { bookId: 43, chapter: 10, verseStart: 10, verseEnd: 10 },
  { bookId: 43, chapter: 15, verseStart: 4, verseEnd: 5 },
  { bookId: 43, chapter: 16, verseStart: 33, verseEnd: 33 },
  { bookId: 45, chapter: 5, verseStart: 8, verseEnd: 8 },
  { bookId: 45, chapter: 8, verseStart: 1, verseEnd: 2 },
  { bookId: 45, chapter: 8, verseStart: 28, verseEnd: 28 },
  { bookId: 45, chapter: 8, verseStart: 38, verseEnd: 39 },
  { bookId: 45, chapter: 12, verseStart: 2, verseEnd: 2 },
  { bookId: 46, chapter: 10, verseStart: 13, verseEnd: 13 },
  { bookId: 46, chapter: 13, verseStart: 4, verseEnd: 7 },
  { bookId: 47, chapter: 4, verseStart: 16, verseEnd: 17 },
  { bookId: 47, chapter: 9, verseStart: 8, verseEnd: 8 },
  { bookId: 47, chapter: 12, verseStart: 9, verseEnd: 10 },
  { bookId: 48, chapter: 5, verseStart: 22, verseEnd: 23 },
  { bookId: 49, chapter: 3, verseStart: 20, verseEnd: 21 },
  { bookId: 49, chapter: 4, verseStart: 32, verseEnd: 32 },
  { bookId: 50, chapter: 4, verseStart: 8, verseEnd: 8 },
  { bookId: 50, chapter: 4, verseStart: 13, verseEnd: 13 },
  { bookId: 50, chapter: 4, verseStart: 19, verseEnd: 19 },
  { bookId: 51, chapter: 3, verseStart: 23, verseEnd: 23 },
  { bookId: 52, chapter: 5, verseStart: 16, verseEnd: 18 },
  { bookId: 58, chapter: 12, verseStart: 1, verseEnd: 2 },
  { bookId: 59, chapter: 1, verseStart: 5, verseEnd: 5 },
];

/** The mood pools are the encouragement library's own references — the verse
 *  card and the "a thought from…" line always read as one voice. */
const POOLS: Record<string, VerseOfDay[]> = Object.fromEntries(
  Object.entries(MOOD_ENCOURAGEMENTS).map(([mood, entries]) => [
    mood,
    entries.map((entry) => ({
      bookId: entry.ref.bookId,
      chapter: entry.ref.chapter,
      verseStart: entry.ref.verseStart,
      verseEnd: entry.ref.verseStart,
    })),
  ]),
);

function hashDay(day: string): number {
  let hash = 0;
  for (const char of day) hash = (hash * 31 + char.charCodeAt(0)) % 2147483647;
  return hash;
}

/** Day of year, 0-based (2024-01-01 anchors leap years safely). */
function dayOfYear(day: string): number {
  const anchor = Date.parse(`${day}T12:00:00Z`);
  const year = new Date(anchor).getUTCFullYear();
  const start = Date.parse(`${year}-01-01T12:00:00Z`);
  return Math.round((anchor - start) / 86_400_000);
}

/** Stable for the whole day: the same mood + date always returns the same
 *  verse, so the card never flickers between renders or re-mounts. With no
 *  check-in recorded, the annual calendar walks the year instead. */
export function pickVerseOfDay(latestMood: string | null, day: string = localDay()): VerseOfDay {
  const pool = (latestMood && POOLS[latestMood]) || null;
  if (pool) return pool[hashDay(`${day}:${latestMood}`) % pool.length];
  return ANNUAL_VERSES[dayOfYear(day) % ANNUAL_VERSES.length];
}
