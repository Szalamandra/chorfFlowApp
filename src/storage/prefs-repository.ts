import type { z } from 'zod';

import { appPrefsSchema, songViewPrefsSchema, type AppPrefs, type SongViewPrefs } from '@/settings/prefs';

import type { Database, SqlConnection } from './database';

export function readPrefs<Prefs>(schema: z.ZodType<Prefs>, stored: string | null | undefined): Prefs {
  let data: unknown = {};
  try {
    data = JSON.parse(stored ?? '{}');
  } catch {
    // Damaged settings are replaced by the defaults.
  }
  return schema.parse(typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {});
}

// The functions below work inside a transaction that is already open.

export async function readAppPrefs(sql: SqlConnection): Promise<AppPrefs> {
  const [row] = await sql.all<{ prefs: string }>('SELECT prefs FROM app_prefs WHERE id = 1');
  return readPrefs(appPrefsSchema, row?.prefs);
}

/** Changes the given settings and keeps the others. */
export async function writeAppPrefs(sql: SqlConnection, changes: Partial<AppPrefs>): Promise<AppPrefs> {
  const prefs = { ...(await readAppPrefs(sql)), ...changes };
  await sql.run('INSERT INTO app_prefs (id, prefs) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET prefs = excluded.prefs', [
    JSON.stringify(prefs),
  ]);
  return prefs;
}

export async function writeSongView(sql: SqlConnection, songId: string, prefs: SongViewPrefs): Promise<void> {
  await sql.run(
    'INSERT INTO song_view_prefs (song_id, prefs) VALUES (?, ?) ON CONFLICT (song_id) DO UPDATE SET prefs = excluded.prefs',
    [songId, JSON.stringify(prefs)],
  );
}

export function createPrefsRepository(database: Database) {
  return {
    loadApp: (): Promise<AppPrefs> => database.transaction(readAppPrefs),

    updateApp: (changes: Partial<AppPrefs>): Promise<AppPrefs> => database.transaction((sql) => writeAppPrefs(sql, changes)),

    loadSongView: (songId: string): Promise<SongViewPrefs> =>
      database.transaction(async (sql) => {
        const [row] = await sql.all<{ prefs: string }>('SELECT prefs FROM song_view_prefs WHERE song_id = ?', [songId]);
        return readPrefs(songViewPrefsSchema, row?.prefs);
      }),

    saveSongView: (songId: string, prefs: SongViewPrefs): Promise<void> =>
      database.transaction((sql) => writeSongView(sql, songId, prefs)),
  };
}
