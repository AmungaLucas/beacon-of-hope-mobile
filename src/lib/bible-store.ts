import type { BibleData } from '@bhope/shared';
import type { SQLiteDatabase } from 'expo-sqlite';

export async function importOfflineBible(connection: SQLiteDatabase, pack: BibleData) {
  if (
    !pack ||
    typeof pack.fingerprint !== 'string' ||
    !pack.fingerprint.trim() ||
    !Array.isArray(pack.versions) ||
    !pack.versions.length ||
    !Array.isArray(pack.verses) ||
    !pack.verses.length
  )
    throw new Error('The offline Bible pack is missing or invalid. Update the app and try again.');

  if (pack.versions.some((version) => !version || typeof version.id !== 'string' || !version.id))
    throw new Error('The offline Bible pack contains an invalid edition.');
  const expected = new Map(pack.versions.map((version) => [version.id, 0]));
  if (expected.size !== pack.versions.length)
    throw new Error('The offline Bible pack contains duplicate edition IDs.');
  for (let index = 0; index < pack.verses.length; index++) {
    const verse = pack.verses[index];
    if (
      !verse ||
      !expected.has(verse.version) ||
      !Number.isInteger(verse.bookId) ||
      verse.bookId < 1 ||
      verse.bookId > 66 ||
      !Number.isInteger(verse.chapter) ||
      verse.chapter < 1 ||
      !Number.isInteger(verse.verse) ||
      verse.verse < 1 ||
      typeof verse.text !== 'string' ||
      !verse.text.trim()
    )
      throw new Error(
        `The offline Bible pack contains an invalid verse at row ${index + 1}. Update the app and try again.`,
      );
    expected.set(verse.version, expected.get(verse.version)! + 1);
  }
  if ([...expected.values()].some((count) => count === 0))
    throw new Error('An offline Bible edition has no verses.');

  const fingerprint = await connection.getFirstAsync<{ value: string }>(
    'SELECT value FROM preferences WHERE key = ?',
    ['bible-fingerprint'],
  );
  const counts = await connection.getAllAsync<{ version: string; total: number }>(
    'SELECT version, COUNT(*) AS total FROM verses GROUP BY version',
  );
  const complete =
    counts.length === expected.size &&
    counts.every((row) => expected.get(row.version) === row.total);
  if (fingerprint?.value === pack.fingerprint && complete) return;

  await connection.withTransactionAsync(async () => {
    await connection.runAsync('DELETE FROM verses');
    for (let offset = 0; offset < pack.verses.length; offset += 100) {
      const chunk = pack.verses.slice(offset, offset + 100);
      await connection.runAsync(
        `INSERT INTO verses (version, book_id, chapter, verse, text) VALUES ${chunk.map(() => '(?,?,?,?,?)').join(',')}`,
        chunk.flatMap((verse) => [
          verse.version,
          verse.bookId,
          verse.chapter,
          verse.verse,
          verse.text,
        ]),
      );
    }
    await connection.runAsync('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)', [
      'bible-fingerprint',
      pack.fingerprint,
    ]);
  });
}
