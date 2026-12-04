import * as SQLite from 'expo-sqlite';
import bible from '@bhope/bible-data';
import type { Note, Reference, Verse } from '@bhope/shared';
import { getBibleVersion } from './bible-catalog';
import { books, isApiBibleVersion } from '@bhope/shared';
import { fetchApiPassage } from './api-bible';
import { importOfflineBible } from './bible-store';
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
      CREATE TABLE IF NOT EXISTS verses (version TEXT, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT, PRIMARY KEY (version, book_id, chapter, verse));
      CREATE TABLE IF NOT EXISTS bookmarks (version TEXT, bookId INTEGER, chapter INTEGER, verse INTEGER, text TEXT, createdAt TEXT, PRIMARY KEY (version, bookId, chapter, verse));`);
    await importOfflineBible(connection, bible);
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
  return (await db()).getAllAsync<Verse>(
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
      await db()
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
      await db()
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
