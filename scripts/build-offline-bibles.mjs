import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVpl, validateCanon } from './bible-vpl.mjs';
import offlinePack from '../config/offline-pack.cjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const inputDirectory = path.resolve(
  process.argv[2] || path.join(projectRoot, '.local/bible-sources'),
);
const config = JSON.parse(
  await readFile(new URL('../config/offline-bibles.json', import.meta.url), 'utf8'),
);
const versions = [];
const verses = [];
const coverage = {};
for (const source of config.sources) {
  const raw = await readFile(path.join(inputDirectory, source.textFile));
  const digest = createHash('sha256').update(raw).digest('hex');
  if (digest !== source.textSha256)
    throw new Error(
      `${source.textFile} differs from the pinned publisher export. Review and update its provenance before importing.`,
    );
  const imported =
    source.format === 'beacon-json'
      ? {
          verses: JSON.parse(raw.toString('utf8'))
            .verses.filter((verse) => verse.version === source.sourceVersion)
            .map((verse) => ({ ...verse, version: source.id })),
          omitted: [],
        }
      : parseVpl(raw.toString('utf8'), source.id);
  coverage[source.id] = { ...validateCanon(imported.verses), omitted: imported.omitted };
  verses.push(...imported.verses);
  const { archiveUrl, archiveSha256, textFile, textSha256, sourceVersion, format, ...metadata } =
    source;
  versions.push({ ...metadata, source: 'offline' });
}
const fingerprint =
  'bhope-open-v2-' +
  createHash('sha256').update(JSON.stringify({ versions, verses })).digest('hex');
const pack = {
  schemaVersion: config.schemaVersion,
  fingerprint,
  sample: false,
  versions,
  coverage,
  verses,
};
const destination = path.join(projectRoot, 'assets/bibles/offline.pack');
await mkdir(path.dirname(destination), { recursive: true });
await writeFile(destination, JSON.stringify(offlinePack.chunkOfflineBible(pack)));
const sampleVerses = verses.filter(
  (verse) =>
    (verse.bookId === 19 && verse.chapter === 23) ||
    (verse.bookId === 43 && verse.chapter === 1 && verse.verse <= 10) ||
    (verse.bookId === 43 && verse.chapter === 3 && verse.verse === 16) ||
    (verse.bookId === 50 && verse.chapter === 4 && [6, 7].includes(verse.verse)),
);
await writeFile(
  new URL('../shared/src/bible.demo.json', import.meta.url),
  JSON.stringify(
    {
      fingerprint: 'sample-' + fingerprint,
      sample: true,
      versions,
      verses: sampleVerses,
    },
    null,
    2,
  ) + '\n',
);
for (const version of versions) {
  const stats = coverage[version.id];
  console.log(
    `${version.abbreviation}: ${stats.books} books, ${stats.chapters} chapters, ${stats.verses} readable verses.`,
  );
}
console.log('Bundled complete offline library: assets/bibles/offline.pack');
