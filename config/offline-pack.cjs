// Keep individual array literals well below Hermes' 65,535-element boundary.
// Metro turns JSON arrays into JavaScript literals, including in Expo Go.
const MAX_VERSES_PER_CHUNK = 16_000;

function chunkOfflineBible(pack) {
  const { verses, ...metadata } = pack;
  const verseChunks = [];
  for (let offset = 0; offset < verses.length; offset += MAX_VERSES_PER_CHUNK)
    verseChunks.push(verses.slice(offset, offset + MAX_VERSES_PER_CHUNK));
  return { ...metadata, verseCount: verses.length, verseChunks };
}

function unpackOfflineBible(pack) {
  if (
    !pack ||
    !Number.isInteger(pack.verseCount) ||
    pack.verseCount < 1 ||
    !Array.isArray(pack.verseChunks) ||
    !pack.verseChunks.length ||
    pack.verseChunks.some(
      (chunk) => !Array.isArray(chunk) || !chunk.length || chunk.length > MAX_VERSES_PER_CHUNK,
    )
  )
    throw new Error(
      'The offline Bible pack has invalid chunks. Update the app and try again.',
    );

  const { verseChunks, verseCount, ...metadata } = pack;
  // Grow the array at runtime instead of compiling a huge literal.
  // Preserve missing entries so validation rejects them instead of dropping verses.
  const verses = [];
  for (const chunk of verseChunks) {
    for (const verse of chunk) verses.push(verse);
  }
  if (verses.length !== verseCount)
    throw new Error('The offline Bible pack is incomplete. Update the app and try again.');
  return { ...metadata, verses };
}

module.exports = { MAX_VERSES_PER_CHUNK, chunkOfflineBible, unpackOfflineBible };
