// The verse card on Today used to be a fixed Psalm 23 line. Now it follows
// the reader: the most recent mood check-in selects a small, curated pool and
// the day picks one, so the verse stays stable all day but moves with the
// heart. With no mood recorded, a default pool rotates by day instead.
import { localDay } from './journey-kit';

export interface VerseOfDay {
  bookId: number;
  chapter: number;
  verseStart: number;
  verseEnd?: number;
}

const POOLS: Record<string, VerseOfDay[]> = {
  grateful: [
    { bookId: 19, chapter: 100, verseStart: 4, verseEnd: 5 },
    { bookId: 52, chapter: 5, verseStart: 18, verseEnd: 18 },
    { bookId: 19, chapter: 103, verseStart: 2, verseEnd: 2 },
  ],
  peaceful: [
    { bookId: 19, chapter: 4, verseStart: 8, verseEnd: 8 },
    { bookId: 23, chapter: 26, verseStart: 3, verseEnd: 3 },
    { bookId: 43, chapter: 16, verseStart: 33, verseEnd: 33 },
  ],
  anxious: [
    { bookId: 50, chapter: 4, verseStart: 6, verseEnd: 7 },
    { bookId: 60, chapter: 5, verseStart: 7, verseEnd: 7 },
    { bookId: 40, chapter: 6, verseStart: 34, verseEnd: 34 },
  ],
  weary: [
    { bookId: 40, chapter: 11, verseStart: 28, verseEnd: 29 },
    { bookId: 23, chapter: 40, verseStart: 31, verseEnd: 31 },
    { bookId: 48, chapter: 6, verseStart: 9, verseEnd: 9 },
  ],
  discouraged: [
    { bookId: 19, chapter: 42, verseStart: 11, verseEnd: 11 },
    { bookId: 5, chapter: 31, verseStart: 8, verseEnd: 8 },
    { bookId: 23, chapter: 41, verseStart: 10, verseEnd: 10 },
  ],
  hopeful: [
    { bookId: 24, chapter: 29, verseStart: 11, verseEnd: 11 },
    { bookId: 45, chapter: 15, verseStart: 13, verseEnd: 13 },
    { bookId: 19, chapter: 71, verseStart: 14, verseEnd: 14 },
  ],
  numb: [
    { bookId: 19, chapter: 34, verseStart: 18, verseEnd: 18 },
    { bookId: 19, chapter: 139, verseStart: 1, verseEnd: 3 },
    { bookId: 45, chapter: 8, verseStart: 26, verseEnd: 26 },
  ],
  joyful: [
    { bookId: 19, chapter: 118, verseStart: 24, verseEnd: 24 },
    { bookId: 50, chapter: 4, verseStart: 4, verseEnd: 4 },
    { bookId: 16, chapter: 8, verseStart: 10, verseEnd: 10 },
  ],
};

const DEFAULT_POOL: VerseOfDay[] = [
  { bookId: 19, chapter: 23, verseStart: 1, verseEnd: 3 },
  { bookId: 43, chapter: 3, verseStart: 16, verseEnd: 16 },
  { bookId: 19, chapter: 46, verseStart: 1, verseEnd: 2 },
  { bookId: 20, chapter: 3, verseStart: 5, verseEnd: 6 },
  { bookId: 25, chapter: 3, verseStart: 22, verseEnd: 23 },
];

function hashDay(day: string): number {
  let hash = 0;
  for (const char of day) hash = (hash * 31 + char.charCodeAt(0)) % 2147483647;
  return hash;
}

/** Stable for the whole day: the same mood + date always returns the same
 *  verse, so the card never flickers between renders or re-mounts. */
export function pickVerseOfDay(latestMood: string | null, day: string = localDay()): VerseOfDay {
  const pool = (latestMood && POOLS[latestMood]) || DEFAULT_POOL;
  return pool[hashDay(`${day}:${latestMood ?? 'none'}`) % pool.length];
}
