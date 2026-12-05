import * as SQLite from 'expo-sqlite';
import { bible, openBibleDatabase } from './bible-data';
import type { Note, Reference, Verse } from '@bhope/shared';
import { getBibleVersion } from './bible-catalog';
import { books, isApiBibleVersion } from '@bhope/shared';
import { fetchApiPassage } from './api-bible';
import { prepareBibleDatabase } from './bible-store';
import {
  deleteThought as apiDeleteThought,
  editThought as apiEditThought,
  fetchThoughtChapter,
  fetchThoughtSummary,
  fetchThoughtVerse,
  likeThought as apiLikeThought,
  postThought as apiPostThought,
  reportThought as apiReportThought,
  syncThoughtDrafts,
  type ThoughtChapter,
  type ThoughtDraftInput,
  type ThoughtItem,
  type ThoughtSummary,
} from './api';
export { getBibleVersion, getBibleLanguage, getSavedVerseLanguage } from './bible-catalog';
export { bible };
export interface Bookmark extends Verse {
  createdAt: string;
}
let database: Promise<SQLite.SQLiteDatabase> | undefined;
let initialization: Promise<void> | undefined;
const db = () => (database ??= SQLite.openDatabaseAsync('beacon-of-hope.db'));
export function initializeStorage(): Promise<void> {
  return (initialization ??= (async () => {
    const connection = await db();
    await connection.execAsync(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS bookmarks (version TEXT, bookId INTEGER, chapter INTEGER, verse INTEGER, text TEXT, createdAt TEXT, PRIMARY KEY (version, bookId, chapter, verse));
      CREATE TABLE IF NOT EXISTS thoughts (client_uuid TEXT PRIMARY KEY, server_id TEXT, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, body TEXT NOT NULL, name TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS thoughts_cache (ref TEXT PRIMARY KEY, payload TEXT NOT NULL, total INTEGER, contributors INTEGER, fetched_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS thoughts_meta (key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at TEXT NOT NULL);
      DROP TABLE IF EXISTS verses;`);
    const thoughtColumns = await connection.getAllAsync<{ name: string }>('PRAGMA table_info(thoughts)');
    if (!thoughtColumns.some((column) => column.name === 'parent_thought_id')) {
      await connection.execAsync('ALTER TABLE thoughts ADD COLUMN parent_thought_id TEXT');
    }
    // The Bible now lives in its own prebuilt database (bible.db), copied from
    // the bundled asset and opened natively — no JS-side verse import. Old
    // installs keep their copy of the former verses table only until this
    // DROP reclaims the space.
    await prepareBibleDatabase(connection);
  })().catch((error) => {
    initialization = undefined;
    throw error;
  }));
}
export async function getPreference(key: string) {
  await initializeStorage();
  return (
    (
      await (
        await db()
      ).getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', [key])
    )?.value ?? null
  );
}
export async function setPreference(key: string, value: string) {
  await initializeStorage();
  await (
    await db()
  ).runAsync('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)', [key, value]);
}
export async function listNotes(): Promise<Note[]> {
  await initializeStorage();
  return (
    await (
      await db()
    ).getAllAsync<{ payload: string }>('SELECT payload FROM notes ORDER BY updated_at DESC')
  ).map((row) => JSON.parse(row.payload));
}
export async function getNote(id: string): Promise<Note | null> {
  await initializeStorage();
  const row = await (
    await db()
  ).getFirstAsync<{ payload: string }>('SELECT payload FROM notes WHERE id = ?', [id]);
  return row ? JSON.parse(row.payload) : null;
}
export async function saveNote(note: Note) {
  await initializeStorage();
  await (
    await db()
  ).runAsync('INSERT OR REPLACE INTO notes (id, payload, updated_at) VALUES (?, ?, ?)', [
    note.id,
    JSON.stringify(note),
    note.updatedAt,
  ]);
}
export async function deleteNote(id: string) {
  await initializeStorage();
  await (await db()).runAsync('DELETE FROM notes WHERE id = ?', [id]);
}
export async function getPassage(reference: Reference, selection: string): Promise<Verse[]> {
  if (isApiBibleVersion(selection)) return fetchApiPassage(reference, selection);
  await initializeStorage();
  const version = getBibleVersion(selection).id;
  return (await openBibleDatabase()).getAllAsync<Verse>(
    'SELECT version, book_id AS bookId, chapter, verse, text FROM verses WHERE version = ? AND book_id = ? AND chapter = ? AND verse >= ? AND verse <= ? ORDER BY verse',
    [
      version,
      reference.bookId,
      reference.chapter,
      reference.verseStart ?? 1,
      reference.verseEnd ?? reference.verseStart ?? 200,
    ],
  );
}
export async function getAvailableChapters(bookId: number, selection: string): Promise<number[]> {
  if (isApiBibleVersion(selection)) {
    const book = books.find((item) => item.id === bookId);
    return book ? Array.from({ length: book.chapters }, (_, index) => index + 1) : [];
  }
  await initializeStorage();
  const version = getBibleVersion(selection).id;
  return (
    await (
      await openBibleDatabase()
    ).getAllAsync<{ chapter: number }>(
      'SELECT DISTINCT chapter FROM verses WHERE version = ? AND book_id = ? ORDER BY chapter',
      [version, bookId],
    )
  ).map((row) => row.chapter);
}
export async function getAvailableBooks(selection: string): Promise<number[]> {
  if (isApiBibleVersion(selection)) return books.map((book) => book.id);
  await initializeStorage();
  const version = getBibleVersion(selection).id;
  return (
    await (
      await openBibleDatabase()
    ).getAllAsync<{ id: number }>(
      'SELECT DISTINCT book_id AS id FROM verses WHERE version = ? ORDER BY book_id',
      [version],
    )
  ).map((row) => row.id);
}
export async function searchBible(query: string, selection: string): Promise<Verse[]> {
  if (isApiBibleVersion(selection))
    throw new Error(
      'Search this online edition by reference, such as John 1:1–10. Word search is available in the offline editions.',
    );
  await initializeStorage();
  const version = getBibleVersion(selection).id;
  if (query.trim().length < 2) return [];
  const escaped = query.trim().replace(/[\\%_]/g, '\\$&');
  return (await openBibleDatabase()).getAllAsync<Verse>(
    "SELECT version, book_id AS bookId, chapter, verse, text FROM verses WHERE version = ? AND text LIKE ? ESCAPE '\\' ORDER BY book_id, chapter, verse LIMIT 50",
    [version, `%${escaped}%`],
  );
}
export async function listBookmarks(): Promise<Bookmark[]> {
  await initializeStorage();
  return (await db()).getAllAsync<Bookmark>('SELECT * FROM bookmarks ORDER BY createdAt DESC');
}
export async function toggleBookmark(verse: Verse) {
  await initializeStorage();
  const connection = await db();
  const params = [verse.version, verse.bookId, verse.chapter, verse.verse];
  const exists = await connection.getFirstAsync(
    'SELECT verse FROM bookmarks WHERE version = ? AND bookId = ? AND chapter = ? AND verse = ?',
    params,
  );
  if (exists)
    await connection.runAsync(
      'DELETE FROM bookmarks WHERE version = ? AND bookId = ? AND chapter = ? AND verse = ?',
      params,
    );
  else
    await connection.runAsync(
      'INSERT INTO bookmarks (version, bookId, chapter, verse, text, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      [...params, verse.text, new Date().toISOString()],
    );
  return !exists;
}

// --- Community verse thoughts: public conversation cached locally, drafts
// written offline are queued and replayed the next time the app is online. ---
function randomUUID(): string {
  // Draft identity only: the server deduplicates per account, so a
  // random v4-shaped string is sufficient for offline thought drafts.
  const hex = '0123456789abcdef';
  let out = '';
  for (let index = 0; index < 32; index += 1) out += hex[Math.floor(Math.random() * 16)];
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}-${out.slice(16, 20)}-${out.slice(20)}`;
}

export interface ThoughtRecord extends Omit<ThoughtItem, 'replies' | 'replyCount'> {
  parentThoughtId?: string;
  clientUuid: string;
  offline: boolean;
  replyCount: number;
  replies: ThoughtRecord[];
}

const thoughtRef = (bookId: number, chapter: number, verse: number) => `${bookId}:${chapter}:${verse}`;

/** Normalise a server item (with replies and engagement) into the record
 *  shape the screen renders; offline drafts carry zeros. */
function toRecord(item: ThoughtItem): ThoughtRecord {
  return {
    ...item,
    likes: Number(item.likes ?? 0),
    liked: Boolean(item.liked),
    replyCount: Number(item.replyCount ?? item.replies?.length ?? 0),
    replies: (item.replies ?? []).map(toRecord),
    clientUuid: item.id,
    offline: false,
  };
}

function parseThread(payload: string | null | undefined): ThoughtItem[] {
  if (!payload) return [];
  try {
    const parsed = JSON.parse(payload);
    return Array.isArray(parsed) ? (parsed as ThoughtItem[]) : [];
  } catch {
    return [];
  }
}

async function cachedMeta(key: string): Promise<{ payload: string; fetchedAt: string } | null> {
  const row = await (
    await db()
  ).getFirstAsync<{ payload: string; fetched_at: string }>(
    'SELECT payload, fetched_at FROM thoughts_meta WHERE key = ?',
    [key],
  );
  return row ? { payload: row.payload, fetchedAt: row.fetched_at } : null;
}

async function storeMeta(key: string, payload: unknown) {
  await (
    await db()
  ).runAsync(
    'INSERT OR REPLACE INTO thoughts_meta (key, payload, fetched_at) VALUES (?, ?, ?)',
    [key, JSON.stringify(payload), new Date().toISOString()],
  );
}

export async function getThoughtBadges(): Promise<ThoughtSummary> {
  await initializeStorage();
  const cached = await cachedMeta('summary');
  const read = (payload: string): ThoughtSummary => JSON.parse(payload);
  try {
    const fresh = await fetchThoughtSummary();
    await storeMeta('summary', fresh);
    return fresh;
  } catch {
    if (cached) {
      try {
        return read(cached.payload);
      } catch {
        /* fall through to an empty summary */
      }
    }
    return { books: [], chapters: [] };
  }
}

export async function getChapterThoughtCounts(
  bookId: number,
  chapter: number,
): Promise<ThoughtChapter> {
  await initializeStorage();
  const key = `chapter:${bookId}:${chapter}`;
  const cached = await cachedMeta(key);
  try {
    const fresh = await fetchThoughtChapter(bookId, chapter);
    await storeMeta(key, fresh);
    return fresh;
  } catch {
    if (cached) {
      try {
        return JSON.parse(cached.payload);
      } catch {
        /* fall through */
      }
    }
  }
  return { thoughts: 0, contributors: 0, verses: [] };
}

async function localDraftsFor(ref: string): Promise<ThoughtRecord[]> {
  const rows = await (
    await db()
  ).getAllAsync<{
    client_uuid: string; server_id: string | null; parent_thought_id: string | null; book_id: number; chapter: number;
    verse: number; body: string; name: string | null; status: string;
    created_at: string; updated_at: string;
  }>(
    'SELECT * FROM thoughts WHERE book_id = ? AND chapter = ? AND verse = ?',
    ref.split(':').map(Number),
  );
  return rows.map((row) => ({
    id: row.server_id ?? row.client_uuid,
    clientUuid: row.client_uuid,
    parentThoughtId: row.parent_thought_id ?? undefined,
    name: row.name ?? 'You',
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    edited: row.updated_at !== row.created_at,
    mine: true,
    likes: 0,
    liked: false,
    replyCount: 0,
    replies: [],
    offline: row.status === 'draft',
  }));
}

/** The thread for one verse: server copy when reachable, cached copy when not;
 *  the reader's own offline drafts always appear at the end. */
export async function getVerseThoughts(
  bookId: number,
  chapter: number,
  verse: number,
): Promise<{ total: number; contributors: number; items: ThoughtRecord[] }> {
  await initializeStorage();
  const ref = thoughtRef(bookId, chapter, verse);
  const row = await (
    await db()
  ).getFirstAsync<{ payload: string; total: number; contributors: number }>(
    'SELECT payload, total, contributors FROM thoughts_cache WHERE ref = ?',
    [ref],
  );
  let items: ThoughtRecord[] = parseThread(row?.payload).map(toRecord);
  let total = row?.total ?? 0;
  let contributors = row?.contributors ?? 0;
  try {
    const fresh = await fetchThoughtVerse(bookId, chapter, verse);
    items = fresh.items.map(toRecord);
    total = fresh.total;
    contributors = fresh.contributors;
    await (
      await db()
    ).runAsync(
      'INSERT OR REPLACE INTO thoughts_cache (ref, payload, total, contributors, fetched_at) VALUES (?, ?, ?, ?, ?)',
      [ref, JSON.stringify(fresh.items), fresh.total, fresh.contributors, new Date().toISOString()],
    );
  } catch {
    /* offline: serve the cache */
  }
  const drafts = (await localDraftsFor(ref)).filter((draft) => draft.offline);
  const known = new Set(items.map((item) => `${item.name}:${item.createdAt}`));
  const visibleDrafts = drafts.filter((draft) => !known.has(`${draft.name}:${draft.createdAt}`));
  const parentIds = new Set(items.map((item) => item.id));
  const merged = [
    ...items.map((item) => ({
      ...item,
      replies: [...(item.replies ?? []), ...visibleDrafts.filter((draft) => draft.parentThoughtId === item.id)],
    })),
    ...visibleDrafts.filter((draft) => !draft.parentThoughtId || !parentIds.has(draft.parentThoughtId)),
  ];
  return { total: total + drafts.filter((draft) => draft.offline).length, contributors, items: merged };
}

/** Publish now if the network allows; otherwise keep it as a local draft.
 *  Replies pass parentThoughtId through so the sync queue can re-attach. */
export async function publishThought(input: {
  bookId: number;
  chapter: number;
  verse: number;
  body: string;
  parentThoughtId?: string;
}): Promise<ThoughtRecord> {
  await initializeStorage();
  const clientUuid = randomUUID();
  const now = new Date().toISOString();
  try {
    const created = await apiPostThought({ ...input, clientUuid });
    await (
      await db()
    ).runAsync(
      'INSERT OR REPLACE INTO thoughts (client_uuid, server_id, book_id, chapter, verse, body, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [clientUuid, created.id, input.bookId, input.chapter, input.verse, input.body, created.name, 'synced', created.createdAt, created.updatedAt],
    );
    return { ...toRecord(created), clientUuid, offline: false };
  } catch (error) {
    if (error instanceof Error && /sign in|401|AUTH/i.test(`${error.message}`)) throw error;
    await (
      await db()
    ).runAsync(
      'INSERT OR REPLACE INTO thoughts (client_uuid, server_id, book_id, chapter, verse, body, name, status, created_at, updated_at, parent_thought_id) VALUES (?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?)',
      [clientUuid, input.bookId, input.chapter, input.verse, input.body, 'draft', now, now, input.parentThoughtId ?? null],
    );
    return {
      id: clientUuid,
      clientUuid,
      parentThoughtId: input.parentThoughtId,
      name: 'You',
      body: input.body,
      createdAt: now,
      updatedAt: now,
      edited: false,
      mine: true,
      likes: 0,
      liked: false,
      replyCount: 0,
      replies: [],
      offline: true,
    };
  }
}

type OwnThought = Pick<ThoughtRecord, 'id' | 'clientUuid' | 'offline'>;

export async function updateOwnThought(record: OwnThought, body: string): Promise<void> {
  await initializeStorage();
  if (!record.offline) {
    await apiEditThought(record.id, body);
    return;
  }
  await (await db()).runAsync(
    'UPDATE thoughts SET body = ?, updated_at = ? WHERE client_uuid = ? AND server_id IS NULL',
    [body, new Date().toISOString(), record.clientUuid],
  );
}

export async function removeOwnThought(record: OwnThought): Promise<void> {
  await initializeStorage();
  if (!record.offline) await apiDeleteThought(record.id);
  await (await db()).runAsync(
    'DELETE FROM thoughts WHERE client_uuid = ? OR server_id = ?',
    [record.clientUuid, record.id],
  );
}

export async function reportVerseThought(id: string): Promise<void> {
  await initializeStorage();
  await apiReportThought(id, '');
}

/** Like toggle — an online-only action (optimistic updates happen in the UI). */
export async function toggleVerseThoughtLike(id: string): Promise<{ liked: boolean; likes: number }> {
  await initializeStorage();
  return apiLikeThought(id);
}

/** Replay offline drafts to the server; called when the app comes online. */
export async function syncThoughtQueue(): Promise<number> {
  await initializeStorage();
  const drafts = await (
    await db()
  ).getAllAsync<{ client_uuid: string; book_id: number; chapter: number; verse: number; body: string; parent_thought_id: string | null }>(
    "SELECT client_uuid, book_id, chapter, verse, body, parent_thought_id FROM thoughts WHERE status = 'draft' ORDER BY created_at LIMIT 50",
  );
  if (!drafts.length) return 0;
  const items: ThoughtDraftInput[] = drafts.map((row) => ({
    clientUuid: row.client_uuid,
    bookId: row.book_id,
    chapter: row.chapter,
    verse: row.verse,
    body: row.body,
    parentThoughtId: row.parent_thought_id ?? undefined,
  }));
  let synced = 0;
  try {
    const { results } = await syncThoughtDrafts(items);
    for (const result of results) {
      if (result.status === 'created' || result.status === 'duplicate') {
        await (
          await db()
        ).runAsync("UPDATE thoughts SET status = 'synced', server_id = COALESCE(?, server_id) WHERE client_uuid = ?", [
          result.id ?? null,
          result.clientUuid,
        ]);
        synced += 1;
      }
    }
  } catch {
    /* still offline: the queue stays for the next attempt */
  }
  return synced;
}
