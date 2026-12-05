const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { getBiblePaths, prepareBible, validateDatabaseHeader } = require('../config/prepare-bible.cjs');
const { chunkOfflineBible } = require('../config/offline-pack.cjs');
const source = fs.readFileSync(path.join(__dirname, '../metro.config.js'), 'utf8');

function load(platform, sample = false) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const root =
    platform === 'win32'
      ? 'C:\\Users\\Reader\\My Projects\\bhope (test)'
      : '/projects/bhope (test)';
  const projectRoot = root;
  const files = getBiblePaths(projectRoot, paths);
  const folders = [paths.join(root, 'node_modules'), paths.join(root, 'shared')];
  const exclusions = [/excluded-default/];
  const defaults = {
    projectRoot,
    watchFolders: folders,
    resolver: { blockList: exclusions, assetExts: ['png'] },
    server: {},
  };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    __dirname: projectRoot,
    module,
    require(name) {
      if (name === 'expo/metro-config') return { getDefaultConfig: () => defaults };
      if (name === './config/prepare-bible.cjs')
        return {
          prepareBible(directory) {
            assert.equal(directory, projectRoot);
            return sample
              ? { pack: files.sample, database: files.database, meta: files.meta }
              : { pack: files.pack, database: files.database, meta: files.meta };
          },
        };
      throw Error(`Unexpected module: ${name}`);
    },
  });
  return { config: module.exports, files, paths, folders, exclusions };
}
for (const platform of ['win32', 'linux']) {
  test(`${platform}: the prebuilt Bible database resolves for native inside the mobile project`, () => {
    const { config, files, paths } = load(platform);
    const relative = paths.relative(config.projectRoot, files.database);
    assert.equal(relative.startsWith('..'), false);
    assert.equal(paths.isAbsolute(relative), false);
    const resolution = config.resolver.resolveRequest(
      {
        resolveRequest(context, filename, target) {
          assert.equal(filename, files.database);
          assert.equal(target, 'android');
          return { type: 'sourceFile', filePath: filename };
        },
      },
      '@bhope/bible-data',
      'android',
    );
    assert.equal(resolution.filePath, files.database);
    assert.notEqual(resolution.filePath, files.legacy);
  });
  test(`${platform}: the JSON pack resolves for web and the metadata alias compiles for both`, () => {
    const { config, files } = load(platform);
    for (const [platformName, expected] of [
      ['web', files.pack],
      ['android', files.database],
    ]) {
      const resolution = config.resolver.resolveRequest(
        {
          resolveRequest(context, filename) {
            assert.equal(filename, expected);
            return { type: 'sourceFile', filePath: filename };
          },
        },
        '@bhope/bible-data',
        platformName,
      );
      assert.equal(resolution.filePath, expected);
    }
    const meta = config.resolver.resolveRequest(
      {
        resolveRequest(context, filename) {
          assert.equal(filename, files.meta);
          return { type: 'sourceFile', filePath: filename };
        },
      },
      '@bhope/bible-meta',
      'android',
    );
    assert.equal(meta.filePath, files.meta);
  });
  test(`${platform}: Expo's watch folders and block-list flags remain unchanged`, () => {
    const { config, folders, exclusions } = load(platform);
    assert.equal(config.watchFolders, folders);
    assert.equal(config.resolver.blockList, exclusions);
    assert.equal(new Set(config.resolver.blockList.map((pattern) => pattern.flags)).size, 1);
  });
  test(`${platform}: the sample alias only redirects the web payload`, () => {
    const { config, files } = load(platform, true);
    for (const [platformName, expected] of [
      ['web', files.sample],
      ['android', files.database],
    ]) {
      config.resolver.resolveRequest(
        {
          resolveRequest(context, filename) {
            assert.equal(filename, expected);
            return { type: 'sourceFile', filePath: filename };
          },
        },
        '@bhope/bible-data',
        platformName,
      );
    }
  });
}
test('other imports still delegate to Expo resolution unchanged', () => {
  const { config } = load('win32');
  const context = {
    resolveRequest(received, name, target) {
      assert.equal(received, context);
      assert.equal(name, 'react');
      assert.equal(target, 'android');
      return 'resolved';
    },
  };
  assert.equal(config.resolver.resolveRequest(context, 'react', 'android'), 'resolved');
});
function fixture(t) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'bhope bible (test)-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const files = getBiblePaths(project);
  const meta = {
    fingerprint: 'open-fixture',
    totalVerses: 1,
    counts: { web: 1 },
    coverage: {},
    versions: [
      { id: 'web', language: 'en', name: 'Open fixture', abbreviation: 'WEB', copyright: 'Fixture', source: 'offline' },
    ],
  };
  function writeMeta() {
    fs.mkdirSync(path.dirname(files.meta), { recursive: true });
    fs.writeFileSync(files.meta, JSON.stringify(meta));
  }
  function writeDatabase() {
    fs.mkdirSync(path.dirname(files.database), { recursive: true });
    const db = new DatabaseSync(files.database);
    db.exec(
      'CREATE TABLE verses (version TEXT, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT, PRIMARY KEY (version, book_id, chapter, verse));',
    );
    db.prepare('INSERT INTO verses VALUES (?,?,?,?,?)').run('web', 1, 1, 1, 'Fixture');
    db.close();
  }
  function writeJson(file, overrides = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const pack = {
      fingerprint: 'open-fixture',
      sample: false,
      versions: meta.versions,
      verses: [{ version: 'web', bookId: 1, chapter: 1, verse: 1, text: 'Fixture' }],
      ...overrides,
    };
    fs.writeFileSync(file, JSON.stringify(file === files.pack ? chunkOfflineBible(pack) : pack));
  }
  function writeAll() {
    writeMeta();
    writeDatabase();
    writeJson(files.pack);
  }
  return { project, files, meta, writeMeta, writeDatabase, writeJson, writeAll };
}
test('fresh clones use the committed offline payloads without a developer-local import', (t) => {
  const { project, files, writeAll } = fixture(t);
  writeAll();
  const prepared = prepareBible(project);
  assert.equal(prepared.pack, files.pack);
  assert.equal(prepared.database, files.database);
  assert.equal(prepared.meta, files.meta);
  assert.equal(fs.existsSync(files.legacy), false);
});
test('a legacy local NIV/SRUV import cannot replace the bundled open editions', (t) => {
  const { project, files, writeAll, writeJson } = fixture(t);
  writeAll();
  writeJson(files.legacy, { fingerprint: 'legacy-private-pack' });
  const originalPack = fs.readFileSync(files.pack, 'utf8');
  const originalDatabase = fs.readFileSync(files.database);
  const old = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(files.pack, old, old);
  const prepared = prepareBible(project);
  assert.equal(prepared.pack, files.pack);
  assert.equal(fs.readFileSync(files.pack, 'utf8'), originalPack);
  assert.deepEqual(fs.readFileSync(files.database), originalDatabase);
  assert.equal(fs.statSync(files.pack).mtimeMs, old.getTime());
});
test('a missing full pack fails clearly instead of silently bundling the sample', (t) => {
  const { project, files, writeMeta, writeDatabase, writeJson } = fixture(t);
  writeMeta();
  writeDatabase();
  writeJson(files.sample, { sample: true });
  assert.throws(() => prepareBible(project), /offline Bible pack is missing/);
  assert.equal(prepareBible(project, 'sample').pack, files.sample);
});
test('a sample cannot masquerade as a full offline pack', (t) => {
  const { project, files, writeMeta, writeDatabase, writeJson } = fixture(t);
  writeMeta();
  writeDatabase();
  writeJson(files.pack, { sample: true });
  assert.throws(() => prepareBible(project), /offline Bible pack is invalid/);
});
test('an old monolithic pack cannot bypass the Hermes-safe loader', (t) => {
  const { project, files, writeMeta, writeDatabase, writeJson } = fixture(t);
  writeMeta();
  writeDatabase();
  writeJson(files.pack);
  const oldPack = JSON.parse(fs.readFileSync(files.pack, 'utf8'));
  oldPack.verses = oldPack.verseChunks.flat();
  delete oldPack.verseChunks;
  fs.writeFileSync(files.pack, JSON.stringify(oldPack));
  assert.throws(() => prepareBible(project), /offline Bible pack has invalid chunks/);
});
test('the bundled database must agree with its metadata', (t) => {
  const { project, files, writeMeta, writeJson } = fixture(t);
  writeMeta();
  writeJson(files.pack);
  // No database file at all fails with the actionable message.
  assert.throws(() => prepareBible(project), /offline Bible database is missing/);
  // A database whose row counts disagree with the metadata fails the build.
  const db = new DatabaseSync(files.database);
  db.exec(
    'CREATE TABLE verses (version TEXT, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT, PRIMARY KEY (version, book_id, chapter, verse));',
  );
  db.close();
  assert.throws(() => prepareBible(project), /does not match its metadata/);
});
test('invalid metadata fails the build before anything resolves', (t) => {
  const { project, files, writeDatabase, writeJson } = fixture(t);
  writeDatabase();
  writeJson(files.pack);
  fs.mkdirSync(path.dirname(files.meta), { recursive: true });
  fs.writeFileSync(files.meta, JSON.stringify({ fingerprint: '' }));
  assert.throws(() => prepareBible(project), /Bible metadata .* is invalid/);
});
test('the header fallback accepts a real database and rejects a corrupted one', (t) => {
  const { project, files, meta, writeMeta, writeDatabase } = fixture(t);
  writeDatabase();
  // The header-only path used on Node without node:sqlite accepts the shipped
  // file and rejects anything that is not a SQLite database.
  validateDatabaseHeader(files.database);
  fs.writeFileSync(files.database, Buffer.from('definitely not a sqlite file', 'utf8'));
  assert.throws(() => validateDatabaseHeader(files.database), /not a valid SQLite file/);
  writeMeta();
  assert.throws(() => prepareBible(project), /not a valid SQLite file/);
});
