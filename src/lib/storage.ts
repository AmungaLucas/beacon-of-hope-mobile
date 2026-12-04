import * as SQLite from 'expo-sqlite';
import bible from '@bhope/bible-data';
import { books, isApiBibleVersion } from '@bhope/shared';
import type { BibleVersion, Language, Note, Reference, Verse } from '@bhope/shared';
import { api } from './api';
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
      CREATE TABLE IF NOT EXISTS verses (version TEXT, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT, PRIMARY KEY (version, book_id, chapter, verse));
      CREATE TABLE IF NOT EXISTS bookmarks (version TEXT, bookId INTEGER, chapter INTEGER, verse INTEGER, text TEXT, createdAt TEXT, PRIMARY KEY (version, bookId, chapter, verse));`);
    const current = await connection.getFirstAsync<{ value: string }>(
      'SELECT value FROM preferences WHERE key = ?',
      ['bible-fingerprint'],
    );
    if (current?.value === bible.fingerprint) return;
    await connection.withTransactionAsync(async () => {
      await connection.runAsync('DELETE FROM verses');
      for (let offset = 0; offset < bible.verses.length; offset += 100) {
        const chunk = bible.verses.slice(offset, offset + 100);
        await connection.runAsync(
          `INSERT INTO verses (version, book_id, chapter, verse, text) VALUES ${chunk.map(() => '(?,?,?,?,?)').join(',')}`,
          chunk.flatMap((verse) => [
            verse.version,
            verse.bookId,
            verse.chapter,
            verse.verse,
            verse.text,
          ]),
        );
      }
      await connection.runAsync('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)', [
        'bible-fingerprint',
        bible.fingerprint,
      ]);
    });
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
// One upstream call may span at most 40 verses (the API clamps ranges);
// whole chapters are fetched in windows until the chapter runs out.
const API_WINDOW = 40;

interface BiblePassageResponse {
  translation: string;
  reference: string;
  text: string;
  verses?: { verse: number; text: string }[];
}

async function fetchApiPassage(reference: Reference, version: BibleVersion): Promise<Verse[]> {
  const rows: Verse[] = [];
  const wholeChapter = !reference.verseEnd && !reference.verseStart;
  const verseStart = Math.max(reference.verseStart ?? 1, 1);
  const verseEnd = Math.min(wholeChapter ? 176 : reference.verseEnd ?? verseStart, 176);
  let start = verseStart;
  do {
    const windowEnd = wholeChapter ? Math.min(start + API_WINDOW - 1, verseEnd) : verseEnd;
    const data = await api<BiblePassageResponse>(
      `/bible/passage?translation=${encodeURIComponent(version)}&bookId=${reference.bookId}&chapter=${reference.chapter}&verseStart=${start}&verseEnd=${windowEnd}`,
    );
    for (const verse of data.verses ?? []) {
      if (typeof verse.verse === 'number' && typeof verse.text === 'string' && verse.text.trim()) {
        rows.push({
          version,
          bookId: reference.bookId,
          chapter: reference.chapter,
          verse: verse.verse,
          text: verse.text.trim(),
        });
      }
    }
    if (!wholeChapter) break;
    const lastVerse = rows.length ? rows[rows.length - 1].verse : start;
    start += API_WINDOW;
    if (lastVerse < windowEnd) break; // chapter ended inside this window
  } while (start <= verseEnd);
  return rows;
}

export async function getPassage(reference: Reference, version: BibleVersion): Promise<Verse[]> {
  await initializeStorage();
  const connection = await db();
  const local = await connection.getAllAsync<Verse>(
    'SELECT version, book_id AS bookId, chapter, verse, text FROM verses WHERE version = ? AND book_id = ? AND chapter = ? AND verse >= ? AND verse <= ? ORDER BY verse',
    [
      version,
      reference.bookId,
      reference.chapter,
      reference.verseStart ?? 1,
      reference.verseEnd ?? reference.verseStart ?? 200,
    ],
  );
  if (!isApiBibleVersion(version)) return local;
  const wholeChapter = !reference.verseEnd && !reference.verseStart;
  const verseStart = Math.max(reference.verseStart ?? 1, 1);
  const verseEnd = Math.min(reference.verseEnd ?? verseStart, 176);
  const covers =
    local.length > 0 &&
    local[0].verse <= verseStart &&
    local[local.length - 1].verse >= verseEnd &&
    (wholeChapter || local.length >= verseEnd - verseStart + 1);
  if (covers) return local;
  const fetched = await fetchApiPassage(reference, version);
  if (fetched.length) {
    await connection.withTransactionAsync(async () => {
      for (const verse of fetched) {
        await connection.runAsync(
          'INSERT OR REPLACE INTO verses (version, book_id, chapter, verse, text) VALUES (?,?,?,?,?)',
          [verse.version, verse.bookId, verse.chapter, verse.verse, verse.text],
        );
      }
    });
    return connection.getAllAsync<Verse>(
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
  return local;
}
export async function getAvailableChapters(bookId: number, version: BibleVersion): Promise<number[]> {
  await initializeStorage();
  if (isApiBibleVersion(version)) {
    // Online bibles read on demand: every chapter of every book is reachable.
    const book = books.find((item) => item.id === bookId);
    return book ? Array.from({ length: book.chapters }, (_, index) => index + 1) : [];
  }
  return (
    await (
      await db()
    ).getAllAsync<{ chapter: number }>(
      'SELECT DISTINCT chapter FROM verses WHERE version = ? AND book_id = ? ORDER BY chapter',
      [version, bookId],
    )
  ).map((row) => row.chapter);
}
export async function getAvailableBooks(version: BibleVersion): Promise<number[]> {
  await initializeStorage();
  if (isApiBibleVersion(version)) return books.map((book) => book.id);
  return (
    await (
      await db()
    ).getAllAsync<{ id: number }>(
      'SELECT DISTINCT book_id AS id FROM verses WHERE version = ? ORDER BY book_id',
      [version],
    )
  ).map((row) => row.id);
}
export async function searchBible(query: string, version: BibleVersion): Promise<Verse[]> {
  await initializeStorage();
  if (query.trim().length < 2) return [];
  const escaped = query.trim().replace(/[\\%_]/g, '\\$&');
  return (await db()).getAllAsync<Verse>(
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
