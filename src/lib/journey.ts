// Journey store: device-first tables in the existing SQLite database, with an
// outbox that replays mood / completion / journal writes to the server when a
// connection exists. Every server write is idempotent per local calendar day,
// so offline replays can never double-count.
//
// The members' notepad (storage.ts notes) is never written from here — the
// journey journal is its own store, per the product commitment that reflections
// stay free, exportable, and never locked.
import * as SQLite from 'expo-sqlite';
import { api } from './api';
import { localDay, tzOffsetString, addCalendarDays, type MoodDay, type StreakInfo } from './journey-kit';

export interface MoodEntry {
  day: string;
  mood: string;
  note: string;
  updatedAt: string;
}

export interface JournalEntry {
  day: string;
  devotionalId: string;
  prompt: string;
  body: string;
  updatedAt: string;
}

export interface JourneyStatus {
  date: string;
  completed: boolean;
  completedAtUtc: string | null;
  mood: MoodEntry | null;
  streak: StreakInfo | null;
}

interface OutboxRow {
  id: number;
  kind: string;
  payload: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

let initialization: Promise<void> | undefined;
const db = () => SQLite.openDatabaseAsync('beacon-of-hope.db');

export function initializeJourneyStorage(): Promise<void> {
  return (initialization ??= (async () => {
    const connection = await db();
    await connection.execAsync(`CREATE TABLE IF NOT EXISTS mood_entries (
        local_date TEXT PRIMARY KEY, mood TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS journey_completions (
        local_date TEXT PRIMARY KEY, devotional_id TEXT, completed_at_utc TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'journey');
      CREATE TABLE IF NOT EXISTS journal_entries (
        journey_date TEXT PRIMARY KEY, devotional_id TEXT, prompt TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS journey_progress (
        local_date TEXT PRIMARY KEY, last_step INTEGER NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS journey_outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payload TEXT NOT NULL,
        created_at TEXT NOT NULL);`);
  })().catch((error) => {
    initialization = undefined;
    throw error;
  }));
}

async function ensure(): Promise<SQLite.SQLiteDatabase> {
  await initializeJourneyStorage();
  return db();
}

// --- Mood ---
export async function getMoodEntry(day: string = localDay()): Promise<MoodEntry | null> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{ local_date: string; mood: string; note: string; updated_at: string }>(
    'SELECT local_date, mood, note, updated_at FROM mood_entries WHERE local_date = ?',
    [day],
  );
  return row ? { day: row.local_date, mood: row.mood, note: row.note, updatedAt: row.updated_at } : null;
}

export async function saveMoodEntry(mood: string, note = '', day: string = localDay()): Promise<MoodEntry> {
  const connection = await ensure();
  const updatedAt = new Date().toISOString();
  await connection.runAsync(
    `INSERT INTO mood_entries (local_date, mood, note, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(local_date) DO UPDATE SET mood = excluded.mood, note = excluded.note, updated_at = excluded.updated_at`,
    [day, mood, note, updatedAt],
  );
  await queueOutbox('mood', { localDate: day, mood, note, tzOffset: tzOffsetString() });
  return { day, mood, note, updatedAt };
}

export async function listMoodDays(limit = 30): Promise<MoodEntry[]> {
  const connection = await ensure();
  const rows = await connection.getAllAsync<{ local_date: string; mood: string; note: string; updated_at: string }>(
    'SELECT local_date, mood, note, updated_at FROM mood_entries ORDER BY local_date DESC LIMIT ?',
    [limit],
  );
  return rows.map((row) => ({ day: row.local_date, mood: row.mood, note: row.note, updatedAt: row.updated_at }));
}

// --- Journal ---
export async function getJournalEntry(day: string = localDay()): Promise<JournalEntry | null> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{
    journey_date: string;
    devotional_id: string | null;
    prompt: string;
    body: string;
    updated_at: string;
  }>('SELECT journey_date, devotional_id, prompt, body, updated_at FROM journal_entries WHERE journey_date = ?', [
    day,
  ]);
  return row
    ? {
        day: row.journey_date,
        devotionalId: row.devotional_id ?? '',
        prompt: row.prompt,
        body: row.body,
        updatedAt: row.updated_at,
      }
    : null;
}

export async function saveJournalEntry(
  body: string,
  meta: { devotionalId?: string; prompt?: string; day?: string } = {},
): Promise<JournalEntry> {
  const day = meta.day ?? localDay();
  const connection = await ensure();
  const updatedAt = new Date().toISOString();
  await connection.runAsync(
    `INSERT INTO journal_entries (journey_date, devotional_id, prompt, body, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(journey_date) DO UPDATE SET
       body = excluded.body, updated_at = excluded.updated_at,
       devotional_id = CASE WHEN excluded.devotional_id != '' THEN excluded.devotional_id ELSE journal_entries.devotional_id END,
       prompt = CASE WHEN excluded.prompt != '' THEN excluded.prompt ELSE journal_entries.prompt END`,
    [day, meta.devotionalId ?? '', meta.prompt ?? '', body, updatedAt],
  );
  await queueOutbox('journal', {
    journeyDate: day,
    devotionalId: meta.devotionalId ?? '',
    prompt: meta.prompt ?? '',
    body,
    updatedAt,
  });
  return { day, devotionalId: meta.devotionalId ?? '', prompt: meta.prompt ?? '', body, updatedAt };
}

export async function listJournalEntries(limit = 365): Promise<JournalEntry[]> {
  const connection = await ensure();
  const rows = await connection.getAllAsync<{
    journey_date: string;
    devotional_id: string | null;
    prompt: string;
    body: string;
    updated_at: string;
  }>('SELECT journey_date, devotional_id, prompt, body, updated_at FROM journal_entries ORDER BY journey_date DESC LIMIT ?', [
    limit,
  ]);
  return rows.map((row) => ({
    day: row.journey_date,
    devotionalId: row.devotional_id ?? '',
    prompt: row.prompt,
    body: row.body,
    updatedAt: row.updated_at,
  }));
}

// --- Completion ---
export async function isJourneyCompleted(day: string = localDay()): Promise<boolean> {
  const connection = await ensure();
  const direct = await connection.getFirstAsync(
    'SELECT local_date FROM journey_completions WHERE local_date = ?',
    [day],
  );
  if (direct) return true;
  // The devotional reader marks readings with a `read:<day>:<id>` preference;
  // that completion counts for the day too (existing storage format, v0.6).
  const readerMark = await connection.getFirstAsync(
    "SELECT key FROM preferences WHERE key LIKE ? LIMIT 1",
    [`read:${day}:%`],
  );
  return Boolean(readerMark);
}

export async function markJourneyComplete(
  devotionalId: string,
  source: 'journey' | 'reader' = 'journey',
  day: string = localDay(),
): Promise<void> {
  const connection = await ensure();
  const already = await connection.getFirstAsync(
    'SELECT local_date FROM journey_completions WHERE local_date = ?',
    [day],
  );
  if (already) return;
  await connection.runAsync(
    'INSERT INTO journey_completions (local_date, devotional_id, completed_at_utc, source) VALUES (?, ?, ?, ?)',
    [day, devotionalId, new Date().toISOString(), source],
  );
  await queueOutbox('complete', { localDate: day, today: localDay(), tzOffset: tzOffsetString() });
}

export async function latestLocalCompletion(): Promise<string | null> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{ local_date: string }>(
    'SELECT local_date FROM journey_completions ORDER BY local_date DESC LIMIT 1',
  );
  return row?.local_date ?? null;
}

/** Total journeys completed on this device — the devotional milestone counter
 *  for the completion reveal. Both sources (journey flow and the devotional
 *  reader) insert into the same table through markJourneyComplete. */
export async function countJourneyCompletions(): Promise<number> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM journey_completions',
  );
  return row?.total ?? 0;
}

// --- Journey progress (device-local resume point for "Continue · N of 7") ---
export async function getJourneyProgress(day: string = localDay()): Promise<number | null> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{ last_step: number }>(
    'SELECT last_step FROM journey_progress WHERE local_date = ?',
    [day],
  );
  return row ? row.last_step : null;
}

export async function saveJourneyProgress(day: string, step: number): Promise<void> {
  const connection = await ensure();
  await connection.runAsync(
    `INSERT INTO journey_progress (local_date, last_step, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(local_date) DO UPDATE SET last_step = excluded.last_step, updated_at = excluded.updated_at`,
    [day, step, new Date().toISOString()],
  );
}

export async function clearJourneyProgress(day: string = localDay()): Promise<void> {
  const connection = await ensure();
  await connection.runAsync('DELETE FROM journey_progress WHERE local_date = ?', [day]);
}

// --- Outbox (offline queue; replays are idempotent on the server) ---
async function queueOutbox(kind: string, payload: Record<string, unknown>) {
  const connection = await ensure();
  await connection.runAsync('INSERT INTO journey_outbox (kind, payload, created_at) VALUES (?, ?, ?)', [
    kind,
    JSON.stringify(payload),
    new Date().toISOString(),
  ]);
}

export async function outboxCount(): Promise<number> {
  const connection = await ensure();
  const row = await connection.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journey_outbox');
  return row?.n ?? 0;
}

/** Replay queued writes. Stops at the first failure and stays queued for later. */
export async function flushOutbox(): Promise<number> {
  const connection = await ensure();
  const rows = await connection.getAllAsync<OutboxRow>(
    'SELECT id, kind, payload FROM journey_outbox ORDER BY id ASC LIMIT 50',
  );
  let sent = 0;
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      if (row.kind === 'mood') await api('/mood', { method: 'POST', body: JSON.stringify(payload) });
      else if (row.kind === 'complete')
        await api('/journey/complete', { method: 'POST', body: JSON.stringify(payload) });
      else if (row.kind === 'journal')
        await api('/journey/journal', { method: 'PUT', body: JSON.stringify(payload) });
      else continue;
      await connection.runAsync('DELETE FROM journey_outbox WHERE id = ?', [row.id]);
      sent += 1;
    } catch {
      break; // offline or server unreachable — keep the queue for the next flush
    }
  }
  return sent;
}

// --- Server status (streak is account-scoped; null when signed out / offline) ---
export async function fetchJourneyStatus(day: string = localDay()): Promise<JourneyStatus | null> {
  try {
    const data = await api<{
      date: string;
      completion: { date: string; completedAtUtc: string; source: string } | null;
      mood: { date: string; mood: string; note: string } | null;
      streak: StreakInfo | null;
    }>(`/journey/status?date=${encodeURIComponent(day)}`);
    return {
      date: data.date,
      completed: Boolean(data.completion),
      completedAtUtc: data.completion?.completedAtUtc ?? null,
      mood: data.mood ? { day: data.mood.date, mood: data.mood.mood, note: data.mood.note, updatedAt: '' } : null,
      streak: data.streak,
    };
  } catch {
    return null; // signed out or offline — the card falls back to local state
  }
}

/** The account's mood history for the pattern strip ([] when signed out / offline). */
export async function fetchMoodHistory(days = 30): Promise<MoodDay[]> {
  try {
    const data = await api<{ items: { date: string; mood: string; updatedAt?: string }[] }>(
      `/mood/history?days=${days}`,
    );
    return data.items.map((item) => ({ day: item.date, mood: item.mood, updatedAt: item.updatedAt ?? '' }));
  } catch {
    return []; // signed out or offline — patterns stay device-local
  }
}

/** Yesterday-only hindsight completion (the server enforces the window). */
export async function backfillYesterday(today: string = localDay()): Promise<boolean> {
  if (!DAY_RE.test(today)) throw new Error(`invalid day: ${today}`);
  const yesterday = addCalendarDays(today, -1);
  try {
    await api('/journey/backfill', {
      method: 'POST',
      body: JSON.stringify({ localDate: yesterday, today, tzOffset: tzOffsetString() }),
    });
    await ensure().then((connection) =>
      connection.runAsync(
        'INSERT OR IGNORE INTO journey_completions (local_date, devotional_id, completed_at_utc, source) VALUES (?, ?, ?, ?)',
        [yesterday, '', new Date().toISOString(), 'backfill'],
      ),
    );
    return true;
  } catch {
    return false;
  }
}

export async function requestJournalExport(): Promise<{ journal: Record<string, unknown>[]; notes: Record<string, unknown>[] } | null> {
  try {
    return await api('/journal/export?format=json');
  } catch {
    return null;
  }
}
