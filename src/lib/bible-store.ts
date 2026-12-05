// Prepares the prebuilt offline Bible database on native. The bundled asset is
// copied into the SQLite directory when the stored fingerprint does not match
// the shipped one (first install or a library update), then the row counts are
// verified against the shipped metadata. Nothing is parsed in JS and no verse
// rows are inserted at runtime.
import * as SQLite from 'expo-sqlite';
import {
  bible,
  bibleMeta,
  installBibleDatabase,
  openBibleDatabase,
  reopenBibleDatabase,
} from './bible-data';
import type { BibleMeta } from './bible-data';
import type { SQLiteDatabase } from 'expo-sqlite';

const PREFERENCE_KEY = 'bible-fingerprint';

async function countsMatch(connection: SQLite.SQLiteDatabase, meta: BibleMeta): Promise<boolean> {
  if (!meta.versions.length) return false;
  const rows = await connection.getAllAsync<{ version: string; total: number }>(
    'SELECT version, COUNT(*) AS total FROM verses GROUP BY version',
  );
  if (rows.length !== meta.versions.length) return false;
  return meta.versions.every(
    (version) =>
      rows.some((row) => row.version === version.id && row.total === meta.counts[version.id]),
  );
}

export async function prepareBibleDatabase(appConnection: SQLiteDatabase): Promise<void> {
  const stored = await appConnection.getFirstAsync<{ value: string }>(
    'SELECT value FROM preferences WHERE key = ?',
    [PREFERENCE_KEY],
  );
  const current = stored?.value === bible.fingerprint;
  if (current) {
    const connection = await openBibleDatabase();
    if (await countsMatch(connection, bibleMeta)) return;
    // A cached fingerprint must never leave an empty or partial library: fall
    // through and reinstall the bundled database from the asset.
  }

  await installBibleDatabase();
  const connection = await reopenBibleDatabase();
  const integrity = await connection.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
  if (integrity?.quick_check !== 'ok')
    throw new Error(
      'The offline Bible library is damaged. Reopen the app to restore it — if it keeps happening, update or reinstall the app.',
    );
  if (!(await countsMatch(connection, bibleMeta)))
    throw new Error(
      'The offline Bible library is incomplete. Reopen the app and try again — if it keeps happening, update the app.',
    );
  await appConnection.runAsync('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)', [
    PREFERENCE_KEY,
    bible.fingerprint,
  ]);
}
