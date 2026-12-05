const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

test('all three shipped open editions contain the complete canon and a reproducible fingerprint', async () => {
  const { validateCanon } = await import('../scripts/bible-vpl.mjs');
  const { unpackOfflineBible } = require('../config/offline-pack.cjs');
  const pack = unpackOfflineBible(
    JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/bibles/offline.pack'), 'utf8')),
  );
  assert.equal(pack.sample, false);
  assert.equal(pack.schemaVersion, 2);
  assert.deepEqual(
    pack.versions.map((version) => version.id),
    ['web', 'kjv', 'onen'],
  );
  for (const version of pack.versions) {
    assert(version.sourceUrl.startsWith('https://'));
    assert(version.licenseUrl.startsWith('https://'));
    assert(version.copyright.length > 30);
    const verses = pack.verses.filter((verse) => verse.version === version.id);
    const coverage = validateCanon(verses);
    assert.equal(coverage.books, 66);
    assert.equal(coverage.chapters, 1189);
    assert.equal(coverage.verses, pack.coverage[version.id].verses);
  }
  const digest = createHash('sha256')
    .update(JSON.stringify({ versions: pack.versions, verses: pack.verses }))
    .digest('hex');
  assert.equal(pack.fingerprint, 'bhope-open-v2-' + digest);
  assert.equal(fs.existsSync(path.join(__dirname, '../assets/private-bible/bible.json')), false);
});

test('VPL import keeps edition numbering and maps BibleWorks and USFM book codes consistently', async () => {
  const { parseVpl } = await import('../scripts/bible-vpl.mjs');
  const imported = parseVpl(
    'JOH 1:1 First\nJOH 1:2 Second\nJOH 1:3 \nMRK 1:1 Mark\nPHP 1:1 Philippians\n',
    'fixture',
  );
  assert.deepEqual(
    imported.verses.map((verse) => verse.bookId),
    [43, 43, 41, 50],
  );
  assert.deepEqual(imported.omitted, [{ bookId: 43, chapter: 1, verse: 3 }]);
  assert.equal(imported.verses[2].verse, 1);
  assert.throws(() => parseVpl('GEN 1:1 One\nGEN 1:1 Duplicate', 'fixture'), /Duplicate/);
  assert.throws(() => parseVpl('GEN 51:1 Invalid', 'fixture'), /Invalid canonical/);
  assert.throws(() => parseVpl('UNKNOWN 1:1 Invalid', 'fixture'), /Invalid VPL/);
});

test('a partial source cannot be published as a full offline Bible', async () => {
  const { parseVpl, validateCanon } = await import('../scripts/bible-vpl.mjs');
  const partial = parseVpl('GEN 1:1 Only a sample', 'fixture');
  assert.throws(() => validateCanon(partial.verses), /Incomplete Bible/);
});

test('Song of Solomon publisher codes resolve to the same canonical book', async () => {
  const { parseVpl } = await import('../scripts/bible-vpl.mjs');
  for (const code of ['SOL', 'SNG']) {
    const { verses } = parseVpl(`${code} 1:1 First\n${code} 8:14 Last`, 'fixture');
    assert.deepEqual(
      verses.map((verse) => verse.bookId),
      [22, 22],
    );
    assert.deepEqual(
      verses.map((verse) => verse.chapter),
      [1, 8],
    );
  }
});
