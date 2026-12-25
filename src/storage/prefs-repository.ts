import { z } from 'zod';

import type { Database } from './database';

// Each setting falls back to its default on its own, so one damaged value can't reset the others.
const appPrefsSchema = z.object({
  chordNaming: z.enum(['english', 'hungarian']).catch('english'),
});
const songViewPrefsSchema = z.object({
  transpose: z.number().int().min(-11).max(11).catch(0),
  fontSize: z.number().min(12).max(60).catch(20),
});

export type AppPrefs = z.infer<typeof appPrefsSchema>;
export type SongViewPrefs = z.infer<typeof songViewPrefsSchema>;

function read<Prefs>(schema: z.ZodType<Prefs>, stored: string | undefined): Prefs {
  let data: unknown = {};
  try {
    data = JSON.parse(stored ?? '{}');
  } catch {
    // Damaged settings are replaced by the defaults.
  }
  return schema.parse(typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {});
}

export function createPrefsRepository(database: Database) {
  return {
    loadApp: (): Promise<AppPrefs> =>
      database.transaction(async (sql) => {
        const [row] = await sql.all<{ prefs: string }>('SELECT prefs FROM app_prefs WHERE id = 1');
        return read(appPrefsSchema, row?.prefs);
      }),

    saveApp: (prefs: AppPrefs): Promise<void> =>
      database.transaction((sql) =>
        sql.run('INSERT INTO app_prefs (id, prefs) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET prefs = excluded.prefs', [
          JSON.stringify(prefs),
        ]),
      ),

    loadSongView: (songId: string): Promise<SongViewPrefs> =>
      database.transaction(async (sql) => {
        const [row] = await sql.all<{ prefs: string }>('SELECT prefs FROM song_view_prefs WHERE song_id = ?', [songId]);
        return read(songViewPrefsSchema, row?.prefs);
      }),

    saveSongView: (songId: string, prefs: SongViewPrefs): Promise<void> =>
      database.transaction((sql) =>
        sql.run(
          'INSERT INTO song_view_prefs (song_id, prefs) VALUES (?, ?) ON CONFLICT (song_id) DO UPDATE SET prefs = excluded.prefs',
          [songId, JSON.stringify(prefs)],
        ),
      ),
  };
}
