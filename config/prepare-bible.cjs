const fs = require('node:fs');
const path = require('node:path');

function getBiblePaths(projectRoot, paths = path) {
  return {
    legacy: paths.join(projectRoot, '.local/bible.json'),
    destination: paths.join(projectRoot, 'assets/bibles/offline.json'),
    sample: paths.join(projectRoot, 'shared/src/bible.demo.json'),
  };
}

function prepareBible(projectRoot, mode = process.env.BHOPE_BIBLE_MODE) {
  const files = getBiblePaths(projectRoot);
  const selected = mode === 'sample' ? files.sample : files.destination;
  if (!fs.existsSync(selected))
    throw new Error(
      'The bundled offline Bible pack is missing. Pull assets/bibles/offline.json from GitHub or rebuild it with npm run bible:import.',
    );
  const pack = JSON.parse(fs.readFileSync(selected, 'utf8'));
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
  // Resolve the committed file in projectRoot directly. Old developer-local
  // NIV/SRUV imports cannot overwrite the open editions. A missing full pack
  // must never silently ship the development sample.
  return selected;
}

module.exports = { getBiblePaths, prepareBible };
