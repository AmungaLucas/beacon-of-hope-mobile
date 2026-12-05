const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const { extractReferences } = require('../shared/src/references.js');
const { chunkOfflineBible } = require('../config/offline-pack.cjs');

const BIBLE_DB_DIR = '/sqlite';
const BIBLE_DB_NAME = 'beacon-bible.db';
const BIBLE_DB_URI = `file://${BIBLE_DB_DIR}/${BIBLE_DB_NAME}`;

function fixturePack() {
  return {
    fingerprint: 'offline-edition-ids-v1',
    sample: true,
    versions: [
      { id: 'open-en', language: 'en', name: 'English fixture', abbreviation: 'EN', copyright: 'Test fixture' },
      { id: 'open-sw', language: 'sw', name: 'Swahili fixture', abbreviation: 'SW', copyright: 'Test fixture' },
    ],
    verses: ['open-en', 'open-sw'].flatMap((version) => [
      ...Array.from({ length: 4 }, (_, i) => ({
        version,
        bookId: 1,
        chapter: 1,
        verse: i + 1,
        text: `${version} beginning ${i + 1}${version === 'open-en' && i === 0 ? ' %_' : ''}`,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        version,
        bookId: 43,
        chapter: 1,
        verse: i + 1,
        text: `${version} word ${i + 1}`,
      })),
    ]),
  };
}

// The small compiled descriptor that bible-data.ts reads synchronously; it
// must always describe the pack the harness pretends is bundled.
function fixtureMeta(pack) {
  const counts = {};
  for (const verse of pack.verses) counts[verse.version] = (counts[verse.version] ?? 0) + 1;
  return {
    fingerprint: pack.fingerprint,
    totalVerses: pack.verses.length,
    counts,
    coverage: {},
    versions: pack.versions.map((version) => ({
      id: version.id,
      language: version.language ?? 'en',
      name: version.name,
      abbreviation: version.abbreviation ?? version.id.toUpperCase(),
      copyright: version.copyright ?? 'Test fixture',
      source: 'offline',
    })),
  };
}

function harness(t) {
  const raw = new DatabaseSync(':memory:'); // the app database
  const bibleRaw = new DatabaseSync(':memory:'); // the copied bible.db
  t.after(() => {
    raw.close();
    bibleRaw.close();
  });
  const localData = new Map();
  let failCopy = false;
  const copiedFiles = new Set();
  let currentPack = fixturePack();

  // The harness replays the native flow: the bundled asset is "copied" into
  // the SQLite directory and afterwards opened as a second database, so the
  // copy overwrites the installed file with the pristine shipped content.
  function seedBible(pack) {
    bibleRaw.exec(
      'DROP TABLE IF EXISTS verses; CREATE TABLE verses (version TEXT, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT, PRIMARY KEY (version, book_id, chapter, verse));',
    );
    bibleRaw.exec('BEGIN');
    const insert = bibleRaw.prepare('INSERT INTO verses VALUES (?,?,?,?,?)');
    for (const verse of pack.verses)
      insert.run(verse.version, verse.bookId, verse.chapter, verse.verse, verse.text);
    bibleRaw.exec('COMMIT');
  }

  function connectionAdapter(db) {
    return {
      async execAsync(sql) {
        db.exec(sql);
      },
      async runAsync(sql, params = []) {
        db.prepare(sql).run(...params);
      },
      async getFirstAsync(sql, params = []) {
        return db.prepare(sql).get(...params) ?? null;
      },
      async getAllAsync(sql, params = []) {
        return db.prepare(sql).all(...params);
      },
      async withTransactionAsync(task) {
        db.exec('BEGIN');
        try {
          await task();
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    };
  }

  const connection = connectionAdapter(raw);
  // The app uses the legacy expo-file-system API (string URIs, promise
  // results): the sandboxed documentDirectory is writable everywhere and
  // openDatabaseAsync receives the same location stripped of its scheme.
  const BIBLE_DB_TARGET = `file:///docs/SQLite/${BIBLE_DB_NAME}`;
  const filesystem = {
    documentDirectory: 'file:///docs/',
    async getInfoAsync(fileUri) {
      return { exists: copiedFiles.has(fileUri), uri: fileUri, size: 0, isDirectory: false };
    },
    async makeDirectoryAsync() {},
    async deleteAsync(fileUri) {
      copiedFiles.delete(fileUri);
    },
    async copyAsync({ to }) {
      if (failCopy) throw Error('Simulated copy failure');
      copiedFiles.add(to);
      seedBible(currentPack);
    },
  };
  const openedDirectories = [];
  const expoSqlite = {
    defaultDatabaseDirectory: BIBLE_DB_DIR,
    async openDatabaseAsync(name, options, directory) {
      // the bible database must always be opened against the copied-to
      // directory (openDatabaseAsync's third argument); the app database
      // intentionally uses expo-sqlite's default location.
      if (name === BIBLE_DB_NAME) openedDirectories.push(directory ?? null);
      if (name === 'beacon-of-hope.db') return connection;
      if (name === BIBLE_DB_NAME) return connectionAdapter(bibleRaw);
      throw Error(`Unexpected database: ${name}`);
    },
  };

  function load(pack, sourceFile = 'storage.ts', apiRequest, meta) {
    // Each load() call compiles a fresh module set — a "restart". Passing a
    // pack swaps the bundled asset the next copy installs.
    if (pack) currentPack = pack;
    const activeMeta = meta ?? fixtureMeta(currentPack);
    const cache = new Map();
    function loadTypescript(filename) {
      if (cache.has(filename)) return cache.get(filename).exports;
      const module = { exports: {} };
      cache.set(filename, module);
      const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
      });
      const requireFromFile = createRequire(filename);
      vm.runInNewContext(
        outputText,
        {
          module,
          exports: module.exports,
          require(name) {
            if (name === 'expo-sqlite') return expoSqlite;
            if (name === 'expo-file-system' || name === 'expo-file-system/legacy') return filesystem;
            if (name === 'expo-asset')
              return {
                Asset: {
                  fromModule: () => ({ downloadAsync: async () => {}, localUri: BIBLE_DB_URI, uri: BIBLE_DB_URI }),
                },
              };
            if (name === '@bhope/bible-data') return 1;
            // transpileModule wraps default imports with __importDefault, which
            // passes plain objects through untouched unless they advertise
            // themselves as ES modules.
            if (name === '@bhope/bible-meta') return { __esModule: true, default: activeMeta };
            if (name === './api')
              return {
                api:
                  apiRequest ??
                  (() => {
                    throw Error('Offline reading attempted a network request');
                  }),
              };
            if (name.startsWith('.')) {
              // Mirror Metro's platform resolution: web sources prefer the
              // .web.ts sibling, native sources the plain .ts module.
              if (sourceFile.endsWith('.web.ts')) {
                const webCandidate = path.resolve(path.dirname(filename), `${name}.web.ts`);
                if (fs.existsSync(webCandidate)) return loadTypescript(webCandidate);
              }
              const candidate = path.resolve(path.dirname(filename), `${name}.ts`);
              if (fs.existsSync(candidate)) return loadTypescript(candidate);
            }
            return requireFromFile(name);
          },
          console,
          Date,
          Map,
          Set,
          Error,
          fetch: async () => ({
            ok: true,
            json: async () => chunkOfflineBible(currentPack),
          }),
          localStorage: {
            getItem: (key) => localData.get(key) ?? null,
            setItem: (key, value) => localData.set(key, value),
            removeItem: (key) => localData.delete(key),
          },
        },
        { filename },
      );
      return module.exports;
    }
    return loadTypescript(path.join(__dirname, '../src/lib', sourceFile));
  }

  return {
    raw,
    bibleRaw,
    connection,
    load,
    openedDirectories,
    failCopy: () => {
      failCopy = true;
    },
    seedBible,
    simulateInstalled: () => {
      copiedFiles.add(BIBLE_DB_TARGET);
      seedBible(currentPack);
    },
  };
}

test('fresh offline installs resolve edition IDs through the selected language', async (t) => {
  const { load, bibleRaw, openedDirectories } = harness(t);
  const storage = load();
  await storage.initializeStorage();
  // Every open must target exactly the sandbox directory the copy wrote to
  // (the copied URI minus its scheme), never expo-sqlite's host-wide default.
  assert(openedDirectories.length);
  assert(openedDirectories.every((directory) => directory === '/docs/SQLite'));
  assert.deepEqual(Array.from(await storage.getAvailableBooks('en')), [1, 43]);
  assert.deepEqual(Array.from(await storage.getAvailableBooks('sw')), [1, 43]);
  const verses = await storage.getPassage({ bookId: 1, chapter: 1 }, 'sw');
  assert.equal(verses.length, 4);
  assert.equal(verses[0].version, 'open-sw');
  assert.equal(verses[0].text, 'open-sw beginning 1');
  await assert.rejects(
    storage.getPassage({ bookId: 1, chapter: 1 }, 'uninstalled-edition'),
    /not installed/,
  );
  assert.equal(await storage.getPreference('bible-fingerprint'), fixturePack().fingerprint);
});

test('the web reader resolves the same edition IDs and preserves its existing local records', async (t) => {
  const { load } = harness(t);
  const storage = load(fixturePack(), 'storage.web.ts');
  await storage.initializeStorage();
  assert.equal(storage.getBibleVersion('sw').id, 'open-sw');
  assert.deepEqual(Array.from(await storage.getAvailableBooks('en')), [1, 43]);
  assert.equal(
    (await storage.getPassage({ bookId: 43, chapter: 1, verseStart: 1, verseEnd: 10 }, 'sw'))
      .length,
    10,
  );
  const saved = {
    version: 'en',
    bookId: 43,
    chapter: 3,
    verse: 16,
    text: 'Original saved wording',
  };
  await storage.toggleBookmark(saved);
  const reopened = load(fixturePack(), 'storage.web.ts');
  await reopened.initializeStorage();
  assert.equal((await reopened.listBookmarks())[0].text, saved.text);
  assert.equal(
    (await reopened.getPassage({ bookId: 1, chapter: 1, verseStart: 1 }, 'en'))[0].version,
    'open-en',
  );
});

test('notebook aliases and ranges use the same offline edition as the reader', async (t) => {
  const { load } = harness(t);
  const storage = load();
  await storage.initializeStorage();
  for (const alias of ['John', 'jhon', 'joh', 'jhn', 'jon', 'jn']) {
    const reference = extractReferences(`Read ${alias} 1:1-10 today`)[0];
    assert(reference, alias);
    const verses = await storage.getPassage(reference, 'en');
    assert.equal(verses.length, 10, alias);
    assert.equal(verses[9].verse, 10);
    assert.equal(verses[0].version, 'open-en');
  }
  assert.equal((await storage.searchBible('beginning', 'sw')).length, 4);
  assert.equal((await storage.searchBible('%_', 'en')).length, 1);
  assert.equal((await storage.searchBible('%_', 'sw')).length, 0);
});

test('a cached fingerprint cannot leave an empty or partial offline Bible after restart', async (t) => {
  const { load, bibleRaw } = harness(t);
  await load().initializeStorage();
  bibleRaw.exec("DELETE FROM verses WHERE version = 'open-sw'");
  const restarted = load();
  await restarted.initializeStorage();
  assert.equal((await restarted.getPassage({ bookId: 1, chapter: 1 }, 'open-sw')).length, 4);
  assert.equal(bibleRaw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, 28);
});

test('Bible replacement preserves notes, preferences and the original saved-verse text', async (t) => {
  const { load } = harness(t);
  const initial = load();
  await initial.initializeStorage();
  const note = {
    id: 'sermon-note',
    title: 'Keep me',
    body: 'Private sermon text',
    updatedAt: '2026-12-04T10:00:00Z',
  };
  await initial.saveNote(note);
  await initial.setPreference('font-size', '24');
  const saved = {
    version: 'en',
    bookId: 43,
    chapter: 3,
    verse: 16,
    text: 'Previously saved translation text',
  };
  await initial.toggleBookmark(saved);
  const replacement = fixturePack();
  replacement.fingerprint = 'new-offline-content-v2';
  replacement.verses[0].text = 'Updated open translation text';
  const updated = load(replacement);
  await updated.initializeStorage();
  assert.equal((await updated.getNote(note.id)).body, note.body);
  assert.equal(await updated.getPreference('font-size'), '24');
  const bookmarks = await updated.listBookmarks();
  assert.equal(bookmarks.length, 1);
  assert.equal(bookmarks[0].version, saved.version);
  assert.equal(bookmarks[0].text, saved.text);
  assert.equal(
    (await updated.getPassage({ bookId: 1, chapter: 1, verseStart: 1, verseEnd: 1 }, 'open-en'))[0]
      .text,
    'Updated open translation text',
  );
});

test('a failed library install preserves the previous Bible, notes and fingerprint', async (t) => {
  const h = harness(t);
  const initial = h.load();
  await initial.initializeStorage();
  await initial.setPreference('language', 'sw');
  h.failCopy();
  const broken = fixturePack();
  broken.fingerprint = 'failed-replacement';
  await assert.rejects(h.load(broken).initializeStorage(), /Simulated copy failure/);
  assert.equal(h.bibleRaw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, 28);
  assert.equal(
    h.raw.prepare("SELECT value FROM preferences WHERE key = 'bible-fingerprint'").get().value,
    fixturePack().fingerprint,
  );
  assert.equal(
    h.raw.prepare("SELECT value FROM preferences WHERE key = 'language'").get().value,
    'sw',
  );
  assert.equal((await initial.getPassage({ bookId: 1, chapter: 1 }, 'open-sw')).length, 4);
});

test('a library whose contents do not match its metadata fails clearly and keeps user data', async (t) => {
  const h = harness(t);
  const initial = h.load();
  await initial.initializeStorage();
  const note = {
    id: 'keep-note',
    title: 'Keep',
    body: 'My note',
    updatedAt: '2026-12-05T10:00:00Z',
  };
  await initial.saveNote(note);
  // The bundled asset lost a verse row, but its descriptor still claims the
  // full count: the install must refuse instead of shipping a partial Bible.
  const broken = fixturePack();
  broken.fingerprint = 'invalid-pack';
  broken.verses.splice(10, 1);
  const overclaimingMeta = { ...fixtureMeta(fixturePack()), fingerprint: 'invalid-pack' };
  await assert.rejects(
    h.load(broken, 'storage.ts', undefined, overclaimingMeta).initializeStorage(),
    /incomplete/,
  );
  assert.equal(
    h.raw.prepare("SELECT value FROM preferences WHERE key = 'bible-fingerprint'").get().value,
    fixturePack().fingerprint,
  );
  assert.equal((await initial.getNote(note.id)).body, note.body);
});

test('online editions fetch long explicit ranges in complete 40-verse windows', async (t) => {
  const { load } = harness(t);
  const requests = [];
  const storage = load(fixturePack(), 'storage.ts', async (request) => {
    const url = new URL(request, 'https://api.example.test');
    requests.push(url.searchParams);
    const start = Number(url.searchParams.get('verseStart'));
    const end = Number(url.searchParams.get('verseEnd'));
    return {
      verses: Array.from({ length: end - start + 1 }, (_, i) => ({
        verse: start + i,
        text: `Online verse ${start + i}`,
      })),
    };
  });
  await storage.initializeStorage();
  assert.equal(
    (await storage.getPassage({ bookId: 43, chapter: 1, verseStart: 1, verseEnd: 51 }, 'appniv'))
      .length,
    51,
  );
  assert.equal(requests.length, 2);
  assert.equal(requests[0].get('translation'), 'appniv');
  assert.equal(requests[1].get('verseStart'), '41');
  assert.equal(requests[1].get('verseEnd'), '51');
  assert.equal((await storage.getPassage({ bookId: 1, chapter: 1 }, 'sw'))[0].version, 'open-sw');
  assert.equal(requests.length, 2, 'offline reading makes no API request');
});

test('online endings and unprovisioned Message errors never substitute an offline edition', async (t) => {
  const { load } = harness(t);
  const storage = load(fixturePack(), 'storage.ts', async (request) => {
    const url = new URL(request, 'https://api.example.test');
    if (url.searchParams.get('translation') === 'msg')
      throw Error('The Message is not provisioned. [BIBLE_NOT_PROVISIONED]');
    const start = Number(url.searchParams.get('verseStart'));
    if (start > 40) throw Error('Chapter ended. [PASSAGE_NOT_FOUND]');
    return {
      verses: Array.from({ length: 40 }, (_, i) => ({ verse: i + 1, text: `Verse ${i + 1}` })),
    };
  });
  await storage.initializeStorage();
  assert.equal((await storage.getPassage({ bookId: 19, chapter: 37 }, 'appniv')).length, 40);
  await assert.rejects(
    storage.getPassage({ bookId: 43, chapter: 1, verseStart: 1 }, 'msg'),
    /TRANSLATION_UNKNOWN|BIBLE_NOT_PROVISIONED|not installed/,
  );
  await assert.rejects(storage.searchBible('grace', 'appniv'), /by reference/);
});

test('the shipped library reads from Genesis to Revelation offline, including every book and chapter', async (t) => {
  const h = harness(t);
  const meta = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../config/bible-meta.json'), 'utf8'),
  );
  const shipped = new DatabaseSync(
    path.join(__dirname, '../assets/bibles/bible.db'),
    { readOnly: true },
  );
  const rows = shipped
    .prepare('SELECT version, book_id AS bookId, chapter, verse, text FROM verses')
    .all();
  shipped.close();
  const pack = {
    fingerprint: meta.fingerprint,
    sample: false,
    versions: meta.versions,
    verses: rows,
  };
  const storage = h.load(pack, 'storage.ts', undefined, meta);
  await storage.initializeStorage();
  for (const edition of meta.versions) {
    assert.equal((await storage.getAvailableBooks(edition.id)).length, 66);
    assert.equal((await storage.getAvailableChapters(19, edition.id)).length, 150);
    const first = await storage.getPassage(
      { bookId: 1, chapter: 1, verseStart: 1, verseEnd: 1 },
      edition.id,
    );
    const last = await storage.getPassage(
      { bookId: 66, chapter: 22, verseStart: 21, verseEnd: 21 },
      edition.id,
    );
    assert.equal(first.length, 1, `${edition.id} Genesis 1:1`);
    assert.equal(last.length, 1, `${edition.id} Revelation 22:21`);
    assert.equal(first[0].version, edition.id);
    assert.equal(last[0].version, edition.id);
    // Song of Solomon / Song of Songs uses canonical book 22 in each edition.
    assert.deepEqual(
      Array.from(await storage.getAvailableChapters(22, edition.id)),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
    for (const [index, count] of [17, 17, 11, 16, 16, 13, 13, 14].entries()) {
      const verses = await storage.getPassage({ bookId: 22, chapter: index + 1 }, edition.id);
      assert.equal(verses.length, count, `${edition.id} Song of Solomon ${index + 1}`);
      assert(verses.every((verse) => verse.version === edition.id && verse.text.trim()));
    }
    for (const alias of ['Song of Solomon', 'Song of Songs', 'Wimbo Ulio Bora']) {
      const reference = extractReferences(`${alias} 1:1-3`)[0];
      assert.equal(reference?.bookId, 22, alias);
      assert.equal((await storage.getPassage(reference, edition.id)).length, 3);
    }
  }
  const restarted = h.load(pack, 'storage.ts', undefined, meta);
  await restarted.initializeStorage();
  assert.equal(
    (
      await restarted.getPassage({ bookId: 43, chapter: 1, verseStart: 1, verseEnd: 10 }, 'kjv')
    ).length,
    10,
  );
  assert.equal(h.bibleRaw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, meta.totalVerses);
});

test('Bible edition restoration keeps the chosen translation and handles removed or legacy editions', async (t) => {
  const h = harness(t);
  // The catalog reads edition metadata from the same prepared library.
  h.simulateInstalled();
  const catalog = h.load(fixturePack(), 'bible-catalog.ts');
  await catalog.loadBibleData();
  assert.equal(catalog.restoreBibleEdition('open-sw', 'en').id, 'open-sw');
  assert.equal(catalog.restoreBibleEdition('appniv', 'en').source, 'api');
  assert.equal(catalog.restoreBibleEdition('removed-edition', 'sw').id, 'open-sw');
  assert.equal(catalog.restoreBibleEdition('en', 'en').id, 'open-en');
});
