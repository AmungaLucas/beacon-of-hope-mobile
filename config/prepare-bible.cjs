// Metro-boot validation for the bundled offline Bible. Both payloads ship as
// assets resolved through the `@bhope/bible-data` alias:
//   - native: assets/bibles/bible.db, a prebuilt SQLite database (no runtime
//     JSON parse, no verse import) described by config/bible-meta.json;
//   - web: assets/bibles/offline.pack, the chunked JSON pack fetched and
//     unpacked at runtime (browsers handle large literals fine).
// Validation here fails the build before Metro resolves a single module, so a
// missing or damaged payload can never ship silently.
const fs = require('node:fs');
const path = require('node:path');
const { unpackOfflineBible } = require('./offline-pack.cjs');

// node:sqlite needs Node >= 23.4 (stable in 24). Without it, fall back to a
// header-only check so Metro can still boot; the full row-count verification
// then happens at runtime on first open (src/lib/bible-store.ts).
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  DatabaseSync = undefined;
}

function getBiblePaths(projectRoot, paths = path) {
  return {
    legacy: paths.join(projectRoot, '.local/bible.json'),
    pack: paths.join(projectRoot, 'assets/bibles/offline.pack'),
    database: paths.join(projectRoot, 'assets/bibles/bible.db'),
    meta: paths.join(projectRoot, 'config/bible-meta.json'),
    sample: paths.join(projectRoot, 'shared/src/bible.demo.json'),
  };
}

function validateMeta(meta) {
  if (
    !meta ||
    typeof meta.fingerprint !== 'string' ||
    !meta.fingerprint ||
    !Array.isArray(meta.versions) ||
    !meta.versions.length ||
    meta.versions.some(
      (version) => !version || typeof version.id !== 'string' || !version.id,
    ) ||
    !meta.versions.every((version) => Number.isInteger(meta.counts[version.id]) && meta.counts[version.id] > 0) ||
    !Number.isInteger(meta.totalVerses) ||
    meta.totalVerses !== meta.versions.reduce((sum, version) => sum + meta.counts[version.id], 0)
  )
    throw new Error(
      'The bundled Bible metadata (config/bible-meta.json) is invalid. Rebuild it with npm run bible:db.',
    );
}

function validateDatabaseHeader(databasePath) {
  // The SQLite file magic: every well-formed database starts with this string.
  const header = fs.readFileSync(databasePath).subarray(0, 16).toString('latin1');
  if (!header.startsWith('SQLite format 3'))
    throw new Error(
      'The bundled offline Bible database is not a valid SQLite file. Restore assets/bibles/bible.db from GitHub or rebuild it with npm run bible:db.',
    );
}

function validateDatabase(databasePath, meta) {
  if (!fs.existsSync(databasePath))
    throw new Error(
      'The bundled offline Bible database is missing. Restore assets/bibles/bible.db from GitHub or rebuild it with npm run bible:db.',
    );
  if (!DatabaseSync) {
    validateDatabaseHeader(databasePath);
    return;
  }
  let rows;
  let db;
  try {
    // node:sqlite opens lazily, so a non-SQLite file can surface its error at
    // the first statement rather than the constructor — cover both.
    db = new DatabaseSync(databasePath, { readOnly: true });
    rows = db.prepare('SELECT version, COUNT(*) AS total FROM verses GROUP BY version').all();
  } catch {
    throw new Error(
      'The bundled offline Bible database is not a valid SQLite file. Restore assets/bibles/bible.db from GitHub or rebuild it with npm run bible:db.',
    );
  } finally {
    db?.close();
  }
  const counts = new Map(rows.map((row) => [row.version, row.total]));
  for (const version of meta.versions)
    if (counts.get(version.id) !== meta.counts[version.id])
      throw new Error(
        `The bundled offline Bible database does not match its metadata (${version.id}: ${counts.get(version.id)} rows, expected ${meta.counts[version.id]}). Rebuild it with npm run bible:db.`,
      );
}

function validatePack(packPath, mode) {
  if (!fs.existsSync(packPath))
    throw new Error(
      'The bundled offline Bible pack is missing. Pull assets/bibles/offline.pack from GitHub or rebuild it with npm run bible:import.',
    );
  const pack = mode === 'sample' ? JSON.parse(fs.readFileSync(packPath, 'utf8')) : unpackOfflineBible(JSON.parse(fs.readFileSync(packPath, 'utf8')));
  if (
    pack.sample !== (mode === 'sample') ||
    typeof pack.fingerprint !== 'string' ||
    !pack.fingerprint ||
    !Array.isArray(pack.versions) ||
    !pack.versions.length ||
    !Array.isArray(pack.verses) ||
    !pack.verses.length
  )
    throw new Error(
      'The bundled offline Bible pack is invalid. Restore it from GitHub before starting Expo.',
    );
}

// Resolve and validate the committed payloads. Old developer-local
// NIV/SRUV imports (.local/bible.json) cannot overwrite the open editions, and
// a missing full pack must never silently ship the development sample.
function prepareBible(projectRoot, mode = process.env.BHOPE_BIBLE_MODE) {
  const files = getBiblePaths(projectRoot);
  const meta = JSON.parse(fs.readFileSync(files.meta, 'utf8'));
  validateMeta(meta);
  validateDatabase(files.database, meta);
  validatePack(mode === 'sample' ? files.sample : files.pack, mode);
  // Native always reads the prebuilt database; web reads the pack (or the
  // sample under BHOPE_BIBLE_MODE=sample).
  return {
    database: files.database,
    meta: files.meta,
    pack: mode === 'sample' ? files.sample : files.pack,
  };
}

module.exports = { getBiblePaths, prepareBible, validateDatabaseHeader };
