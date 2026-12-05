const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const { extractReferences } = require('../shared/src/references.js');
const { chunkOfflineBible, unpackOfflineBible } = require('../config/offline-pack.cjs');

function fixturePack() {
  return {
    fingerprint: 'offline-edition-ids-v1',
    sample: true,
    versions: [
      { id: 'open-en', language: 'en', name: 'English fixture', copyright: 'Test fixture' },
      { id: 'open-sw', language: 'sw', name: 'Swahili fixture', copyright: 'Test fixture' },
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

function harness(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  const localData = new Map();
  let failImport = false;
  const connection = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params = []) {
      if (failImport && sql.startsWith('INSERT INTO verses'))
        throw Error('Simulated import failure');
      return raw.prepare(sql).run(...params);
    },
    async getFirstAsync(sql, params = []) {
      return raw.prepare(sql).get(...params) ?? null;
    },
    async getAllAsync(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  function load(pack = fixturePack(), sourceFile = 'storage.ts', apiRequest) {
    // Each load() call compiles a fresh module set — a "restart". The pack
    // loads through src/lib/bible-data.ts: expo-asset resolves the bundled
    // asset and fetch() returns the chunked JSON, so the harness replays that
    // sequence against the fixture pack.
    const cache = new Map();
    const assetFetch = async () => ({
      ok: true,
      json: async () => chunkOfflineBible(pack),
    });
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
            if (name === 'expo-sqlite')
              return {
                async openDatabaseAsync(databaseName) {
                  assert.equal(databaseName, 'beacon-of-hope.db');
                  return connection;
                },
              };
            if (name === 'expo-asset')
              return {
                Asset: {
                  fromModule: () => ({
                    downloadAsync: async () => {},
                    localUri: null,
                    uri: 'fixture://offline.pack',
                  }),
                },
              };
            if (name === '@bhope/bible-data') return 1;
            if (name === './api')
              return {
                api:
                  apiRequest ??
                  (() => {
                    throw Error('Offline reading attempted a network request');
                  }),
              };
            if (name.startsWith('.')) {
              const candidate = path.resolve(path.dirname(filename), name + '.ts');
              if (fs.existsSync(candidate)) return loadTypescript(candidate);
            }
            return requireFromFile(name);
          },
          console,
          Date,
          Map,
          Set,
          Error,
          fetch: assetFetch,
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
    connection,
    load,
    failImport: () => {
      failImport = true;
    },
  };
}

test('fresh offline installs resolve edition IDs through the selected language', async (t) => {
  const { load } = harness(t);
  const storage = load();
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
  const { raw, load } = harness(t);
  await load().initializeStorage();
  raw.exec("DELETE FROM verses WHERE version = 'open-sw'");
  const restarted = load();
  await restarted.initializeStorage();
  assert.equal((await restarted.getPassage({ bookId: 1, chapter: 1 }, 'open-sw')).length, 4);
  assert.equal(raw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, 28);
});

test('Bible replacement preserves notes, preferences and the original saved-verse text', async (t) => {
  const { load } = harness(t);
  const initial = load();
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
});

test('a failed import rolls back without deleting the previously readable Bible or user data', async (t) => {
  const h = harness(t);
  const initial = h.load();
  await initial.initializeStorage();
  await initial.setPreference('language', 'sw');
  h.failImport();
  const broken = fixturePack();
  broken.fingerprint = 'failed-replacement';
  await assert.rejects(h.load(broken).initializeStorage(), /Simulated import failure/);
  assert.equal(h.raw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, 28);
  assert.equal(
    h.raw.prepare("SELECT value FROM preferences WHERE key = 'bible-fingerprint'").get().value,
    fixturePack().fingerprint,
  );
  assert.equal(
    h.raw.prepare("SELECT value FROM preferences WHERE key = 'language'").get().value,
    'sw',
  );
});

test('the shipped pack reads from Genesis to Revelation offline, including every book and chapter', async (t) => {
  const { raw, load } = harness(t);
  const pack = unpackOfflineBible(
    JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/bibles/offline.pack'), 'utf8')),
  );
  const storage = load(pack);
  await storage.initializeStorage();
  for (const language of ['en', 'sw']) {
    const edition = pack.versions.find((version) => version.language === language);
    assert(edition);
    assert.equal((await storage.getAvailableBooks(language)).length, 66);
    assert.equal((await storage.getAvailableChapters(19, language)).length, 150);
    const first = await storage.getPassage(
      { bookId: 1, chapter: 1, verseStart: 1, verseEnd: 1 },
      language,
    );
    const last = await storage.getPassage(
      { bookId: 66, chapter: 22, verseStart: 21, verseEnd: 21 },
      language,
    );
    assert.equal(first.length, 1);
    assert.equal(last.length, 1);
    assert.equal(first[0].version, edition.id);
    assert.equal(last[0].version, edition.id);
    const chapterCount = raw
      .prepare(
        'SELECT COUNT(*) AS total FROM (SELECT DISTINCT book_id, chapter FROM verses WHERE version = ?)',
      )
      .get(edition.id);
    assert.equal(chapterCount.total, 1189);
    const restarted = load(pack);
    assert.equal(
      (
        await restarted.getPassage(
          { bookId: 43, chapter: 1, verseStart: 1, verseEnd: 10 },
          language,
        )
      ).length,
      10,
    );
  }
  assert.equal(raw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, pack.verses.length);
  assert.equal(
    (await storage.getPassage({ bookId: 43, chapter: 3, verseStart: 16 }, 'kjv'))[0].version,
    'kjv',
  );
  // Song of Solomon / Song of Songs uses canonical book 22 in each edition.
  for (const edition of pack.versions) {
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
});

test('a missing verse gives a useful import error and preserves the existing Bible and notes', async (t) => {
  const h = harness(t);
  const initial = h.load();
  const note = {
    id: 'keep-note',
    title: 'Keep',
    body: 'My note',
    updatedAt: '2026-12-05T10:00:00Z',
  };
  await initial.saveNote(note);
  for (const invalid of [undefined, null, {}]) {
    const broken = fixturePack();
    broken.fingerprint = 'invalid-pack';
    broken.verses[10] = invalid;
    await assert.rejects(h.load(broken).initializeStorage(), /invalid verse at row 11/);
    assert.equal(h.raw.prepare('SELECT COUNT(*) AS total FROM verses').get().total, 28);
    assert.equal((await initial.getNote(note.id)).body, note.body);
  }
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

test('a partly cached API chapter cannot replace a complete online chapter', async (t) => {
  const { load, raw } = harness(t);
  let requests = 0;
  const storage = load(fixturePack(), 'storage.ts', async (request) => {
    requests++;
    const url = new URL(request, 'https://api.example.test');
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
  raw
    .prepare('INSERT INTO verses VALUES (?,?,?,?,?)')
    .run('appniv', 19, 119, 1, 'Old partial cache');
  const verses = await storage.getPassage({ bookId: 19, chapter: 119 }, 'appniv');
  assert.equal(verses.length, 176);
  assert.equal(requests, 5);
  assert.equal(verses[175].verse, 176);
  assert.equal(verses[0].version, 'appniv');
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
  assert.equal((await storage.getPassage({ bookId: 19, chapter: 37 }, 'appniv')).length, 40);
  await assert.rejects(
    storage.getPassage({ bookId: 43, chapter: 1, verseStart: 1 }, 'msg'),
    /TRANSLATION_UNKNOWN|BIBLE_NOT_PROVISIONED|not installed/,
  );
  await assert.rejects(storage.searchBible('grace', 'appniv'), /by reference/);
});

test('Bible edition restoration keeps the chosen translation and handles removed or legacy editions', async (t) => {
  const { load } = harness(t);
  const catalog = load(fixturePack(), 'bible-catalog.ts');
  // The pack fills the shared bible object asynchronously; flush the load
  // (bible-catalog re-exports the loader from bible-data).
  await catalog.loadBibleData();
  assert.equal(catalog.restoreBibleEdition('open-sw', 'en').id, 'open-sw');
  assert.equal(catalog.restoreBibleEdition('appniv', 'en').source, 'api');
  assert.equal(catalog.restoreBibleEdition('removed-edition', 'sw').id, 'open-sw');
  assert.equal(catalog.restoreBibleEdition('en', 'en').id, 'open-en');
});
