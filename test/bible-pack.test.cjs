const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  MAX_VERSES_PER_CHUNK,
  chunkOfflineBible,
  unpackOfflineBible,
} = require('../config/offline-pack.cjs');

test('the shipped library has no oversized literals and retains every verse across the Hermes boundary', () => {
  // The pack ships as a plain .pack asset; the app fetches and unpacks it at
  // runtime, so exercising unpackOfflineBible here mirrors the real load path.
  const raw = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../assets/bibles/offline.pack'), 'utf8'),
  );
  const pack = unpackOfflineBible(raw);
  assert.equal(raw.verses, undefined);
  assert.equal(raw.verseCount, 93_303);
  assert.equal(pack.verses.length, raw.verseCount);
  assert(raw.verseChunks.every((chunk) => chunk.length <= MAX_VERSES_PER_CHUNK));
  assert(MAX_VERSES_PER_CHUNK < 65_535);
  for (const index of [0, 15_999, 16_000, 65_534, 65_535, 65_536, 93_302]) {
    assert.equal(
      pack.verses[index],
      raw.verseChunks[Math.floor(index / MAX_VERSES_PER_CHUNK)][index % MAX_VERSES_PER_CHUNK],
    );
    assert.equal(typeof pack.verses[index].version, 'string');
  }
});

test('pack generation preserves text, order and metadata as the library grows', () => {
  const original = {
    fingerprint: 'fixture',
    versions: [{ id: 'fixture' }],
    coverage: { fixture: { verses: 65_537 } },
    verses: Array.from({ length: 65_537 }, (_, index) => ({
      version: 'fixture',
      text: `Verse ${index + 1}`,
    })),
  };
  const packed = chunkOfflineBible(original);
  assert.deepEqual(unpackOfflineBible(packed), original);
  assert.equal(packed.verseChunks.length, Math.ceil(original.verses.length / MAX_VERSES_PER_CHUNK));
});

test('missing, empty, oversized or incomplete chunks fail instead of silently losing Scripture', () => {
  const pack = chunkOfflineBible({ verses: [{ version: 'fixture' }] });
  for (const invalid of [
    undefined,
    {},
    { ...pack, verseChunks: [] },
    { ...pack, verseChunks: [null] },
    { ...pack, verseChunks: [[]] },
    { ...pack, verseChunks: [Array(MAX_VERSES_PER_CHUNK + 1).fill({ version: 'fixture' })] },
    { ...pack, verseCount: 2 },
  ])
    assert.throws(() => unpackOfflineBible(invalid), /offline Bible pack/);
});

test('missing verse entries are preserved for import validation to reject', () => {
  const pack = unpackOfflineBible({ verseCount: 2, verseChunks: [[{ version: 'fixture' }, ,]] });
  assert.equal(pack.verses.length, 2);
  assert.equal(pack.verses[1], undefined);
});
