import { SCHEMA_VERSION, songSchema, type SongDoc } from '@/song/schema';
import { readSong, type ReadResult } from '@/song/upgrade';

import type { Database } from './database';

export type SongSummary = {
  id: string;
  title: string;
  artist: string | null;
  kind: SongDoc['meta']['kind'];
  key: string | null;
  bpm: number | null;
  updatedAt: string;
};

function parseStored(doc: string): ReadResult {
  try {
    return readSong(JSON.parse(doc));
  } catch {
    return { status: 'invalid', problem: 'The stored song is damaged.' };
  }
}

export function createSongRepository(database: Database, now: () => Date = () => new Date()) {
  return {
    /** All songs that aren't deleted, most recently changed first. */
    list: (): Promise<SongSummary[]> =>
      database.transaction((sql) =>
        sql.all<SongSummary>(
          `SELECT id, title, artist, kind, song_key AS key, bpm, updated_at AS updatedAt
           FROM songs WHERE deleted_at IS NULL ORDER BY updated_at DESC, title`,
        ),
      ),

    load: (id: string): Promise<ReadResult | { status: 'missing' }> =>
      database.transaction(async (sql) => {
        const [row] = await sql.all<{ doc: string }>('SELECT doc FROM songs WHERE id = ? AND deleted_at IS NULL', [id]);
        return row ? parseStored(row.doc) : { status: 'missing' };
      }),

    /** Saves the whole song and returns its new revision. Refuses to replace a stored song it can't read. */
    save: (song: SongDoc): Promise<number> => {
      const valid = songSchema.parse(song);
      const { title, artist, kind, key, bpm } = valid.meta;
      return database.transaction(async (sql) => {
        const [stored] = await sql.all<{ doc: string }>('SELECT doc FROM songs WHERE id = ?', [valid.id]);
        if (stored && parseStored(stored.doc).status !== 'ok')
          throw new Error(`"${title}" was not saved, because the stored version can't be read and would be lost.`);

        await sql.run(
          `INSERT INTO songs (id, doc, schema_version, title, artist, kind, song_key, bpm, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             doc = excluded.doc, schema_version = excluded.schema_version, title = excluded.title,
             artist = excluded.artist, kind = excluded.kind, song_key = excluded.song_key, bpm = excluded.bpm,
             updated_at = excluded.updated_at, revision = revision + 1`,
          [valid.id, JSON.stringify(valid), SCHEMA_VERSION, title, artist ?? null, kind, key ?? null, bpm ?? null, now().toISOString()],
        );
        const [row] = await sql.all<{ revision: number }>('SELECT revision FROM songs WHERE id = ?', [valid.id]);
        return row?.revision ?? 1;
      });
    },

    /** Marks a song as deleted. Its data stays in the database. */
    remove: (id: string): Promise<void> =>
      database.transaction((sql) =>
        sql.run('UPDATE songs SET deleted_at = ?, revision = revision + 1 WHERE id = ? AND deleted_at IS NULL', [
          now().toISOString(),
          id,
        ]),
      ),
  };
}

export type SongRepository = ReturnType<typeof createSongRepository>;
