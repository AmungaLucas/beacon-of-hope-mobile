const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { getBiblePaths, prepareBible } = require('../config/prepare-bible.cjs');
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
            return sample ? files.sample : files.runtime;
          },
        };
      throw Error(`Unexpected module: ${name}`);
    },
  });
  return { config: module.exports, files, paths, folders, exclusions };
}
for (const platform of ['win32', 'linux']) {
  test(`${platform}: the full Bible resolves normally inside the mobile project`, () => {
    const { config, files, paths } = load(platform);
    const relative = paths.relative(config.projectRoot, files.runtime);
    assert.equal(relative.startsWith('..'), false);
    assert.equal(paths.isAbsolute(relative), false);
    const resolution = config.resolver.resolveRequest(
      {
        resolveRequest(context, filename, target) {
          assert.equal(filename, files.runtime);
          assert.equal(target, 'android');
          return { type: 'sourceFile', filePath: filename };
        },
      },
      '@bhope/bible-data',
      'android',
    );
    assert.equal(resolution.filePath, files.runtime);
    assert.notEqual(resolution.filePath, files.legacy);
  });
  test(`${platform}: Expo's watch folders and block-list flags remain unchanged`, () => {
    const { config, folders, exclusions } = load(platform);
    assert.equal(config.watchFolders, folders);
    assert.equal(config.resolver.blockList, exclusions);
    assert.equal(new Set(config.resolver.blockList.map((pattern) => pattern.flags)).size, 1);
  });
  test(`${platform}: the sample alias also delegates through normal Metro resolution`, () => {
    const { config, files } = load(platform, true);
    config.resolver.resolveRequest(
      {
        resolveRequest(context, filename) {
          assert.equal(filename, files.sample);
          return { type: 'sourceFile', filePath: filename };
        },
      },
      '@bhope/bible-data',
      'android',
    );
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
  function write(file, overrides = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const pack = {
      fingerprint: 'open-fixture',
      sample: false,
      versions: [{ id: 'web', language: 'en', name: 'Open fixture', copyright: 'Fixture' }],
      verses: [{ version: 'web', bookId: 1, chapter: 1, verse: 1, text: 'Fixture' }],
      ...overrides,
    };
    fs.writeFileSync(
      file,
      JSON.stringify(file === files.destination ? chunkOfflineBible(pack) : pack),
    );
    if (file === files.destination) fs.writeFileSync(files.runtime, 'module.exports = {};');
  }
  return { project, files, write };
}
test('fresh clones use the committed offline pack without a developer-local import', (t) => {
  const { project, files, write } = fixture(t);
  write(files.destination);
  assert.equal(prepareBible(project), files.runtime);
  assert.equal(fs.existsSync(files.legacy), false);
});
test('a legacy local NIV/SRUV import cannot replace the bundled open editions', (t) => {
  const { project, files, write } = fixture(t);
  write(files.destination);
  write(files.legacy, { fingerprint: 'legacy-private-pack' });
  const original = fs.readFileSync(files.destination, 'utf8');
  const old = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(files.destination, old, old);
  assert.equal(prepareBible(project), files.runtime);
  assert.equal(fs.readFileSync(files.destination, 'utf8'), original);
  assert.equal(fs.statSync(files.destination).mtimeMs, old.getTime());
});
test('a missing full pack fails clearly instead of silently bundling the sample', (t) => {
  const { project, files, write } = fixture(t);
  write(files.sample, { sample: true });
  assert.throws(() => prepareBible(project), /offline Bible pack is missing/);
  assert.equal(prepareBible(project, 'sample'), files.sample);
});
test('a sample cannot masquerade as a full offline Bible', (t) => {
  const { project, files, write } = fixture(t);
  write(files.destination, { sample: true });
  assert.throws(() => prepareBible(project), /offline Bible pack is invalid/);
});

test('a missing runtime loader fails before bundling the raw JSON', (t) => {
  const { project, files, write } = fixture(t);
  write(files.destination);
  fs.unlinkSync(files.runtime);
  assert.throws(() => prepareBible(project), /offline Bible loader is missing/);
});

test('an old monolithic pack cannot bypass the Hermes-safe loader', (t) => {
  const { project, files, write } = fixture(t);
  write(files.destination);
  const oldPack = JSON.parse(fs.readFileSync(files.destination, 'utf8'));
  oldPack.verses = oldPack.verseChunks.flat();
  delete oldPack.verseChunks;
  fs.writeFileSync(files.destination, JSON.stringify(oldPack));
  assert.throws(() => prepareBible(project), /offline Bible pack has invalid chunks/);
});
