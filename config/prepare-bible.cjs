const fs = require('node:fs');
const path = require('node:path');

function getBiblePaths(projectRoot, paths = path) {
  return {
    source: paths.join(projectRoot, '.local/bible.json'),
    destination: paths.join(projectRoot, 'assets/private-bible/bible.json'),
    sample: paths.join(projectRoot, 'shared/src/bible.demo.json'),
  };
}

function prepareBible(projectRoot, mode = process.env.BHOPE_BIBLE_MODE) {
  const files = getBiblePaths(projectRoot);
  if (mode === 'sample') return files.sample;
  if (!fs.existsSync(files.source)) {
    // No developer-local import: use the committed licensed text when present.
    // The asset is versioned with this repo, so a build made from a checkout can
    // never be stale relative to it; only a repo stripped of the asset (or a
    // scratch fixture) falls back to the development sample.
    return fs.existsSync(files.destination) ? files.destination : files.sample;
  }
  const contents = fs.readFileSync(files.source);
  if (
    fs.existsSync(files.destination) &&
    !fs.lstatSync(files.destination).isSymbolicLink() &&
    fs.readFileSync(files.destination).equals(contents)
  )
    return files.destination;
  fs.mkdirSync(path.dirname(files.destination), { recursive: true });
  const temporary = `${files.destination}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, contents, { mode: 0o600 });
    fs.renameSync(temporary, files.destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return files.destination;
}

module.exports = { getBiblePaths, prepareBible };
