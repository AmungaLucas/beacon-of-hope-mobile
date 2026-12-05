// Runtime unpacking of the chunked offline Bible pack. Metro compiles JSON
// modules into a single object literal, and Hermes cannot reliably compile
// very large literals (verses silently drop), so the pack ships as a plain
// asset that is fetched and parsed here instead of imported as a module.
import type { BibleData, Verse } from '@bhope/shared';

// Keep individual array literals well below Hermes' 65,535-element boundary.
const MAX_VERSES_PER_CHUNK = 16_000;

export function unpackOfflineBible(pack: unknown): BibleData {
  const raw = pack as Partial<BibleData> & {
    verseCount?: unknown;
    verseChunks?: unknown;
  } | null;
  if (
    !raw ||
    typeof raw !== 'object' ||
    !Number.isInteger(raw.verseCount) ||
    (raw.verseCount as number) < 1 ||
    !Array.isArray(raw.verseChunks) ||
    !raw.verseChunks.length ||
    raw.verseChunks.some(
      (chunk: unknown) =>
        !Array.isArray(chunk) || !chunk.length || chunk.length > MAX_VERSES_PER_CHUNK,
    )
  )
    throw new Error(
      'The offline Bible pack has invalid chunks. Update the app and try again.',
    );

  const { verseChunks, verseCount, ...metadata } = raw as {
    verseChunks: unknown[][];
    verseCount: number;
  } & Partial<BibleData>;
  // Grow the array at runtime instead of compiling a huge literal.
  // Preserve missing entries so validation rejects them instead of dropping verses.
  const verses: Verse[] = [];
  for (const chunk of verseChunks) {
    for (const verse of chunk) verses.push(verse as Verse);
  }
  if (verses.length !== verseCount)
    throw new Error(
      'The offline Bible pack is incomplete. Update the app and try again.',
    );
  return { ...(metadata as BibleData), verses };
}
