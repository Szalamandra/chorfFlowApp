import type { SongViewPrefs } from '@/settings/prefs';
import { SCHEMA_VERSION, songSchema, type SongDoc } from '@/song/schema';
import { readSong, type ReadResult } from '@/song/upgrade';

import type { Database, SqlConnection } from './database';
import { writeSongView } from './prefs-repository';

export type SongSummary = {
  id: string;
  title: string;
  artist: string | null;
  kind: SongDoc['meta']['kind'];
  key: string | null;
  bpm: number | null;
  updatedAt: string;
};

export function parseStored(doc: string): ReadResult {
  try {
    return readSong(JSON.parse(doc));
  } catch {
    return { status: 'invalid', problem: 'The stored song is damaged.' };
  }
}

/**
 * Writes the whole song inside an open transaction, and brings it back if it was deleted.
 * Every song is written here, so the library columns always follow the document.
 * Refuses to replace a stored song it can't read.
 */
export async function writeSong(sql: SqlConnection, song: SongDoc, updatedAt: string): Promise<number> {
  const valid = songSchema.parse(song);
  const { title, artist, kind, key, bpm } = valid.meta;
  const [stored] = await sql.all<{ doc: string }>('SELECT doc FROM songs WHERE id = ?', [valid.id]);
  if (stored && parseStored(stored.doc).status !== 'ok')
    throw new Error(`"${title}" was not saved, because the stored version can't be read and would be lost.`);

  await sql.run(
    `INSERT INTO songs (id, doc, schema_version, title, artist, kind, song_key, bpm, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       doc = excluded.doc, schema_version = excluded.schema_version, title = excluded.title,
       artist = excluded.artist, kind = excluded.kind, song_key = excluded.song_key, bpm = excluded.bpm,
       updated_at = excluded.updated_at, revision = revision + 1, deleted_at = NULL`,
    [valid.id, JSON.stringify(valid), SCHEMA_VERSION, title, artist ?? null, kind, key ?? null, bpm ?? null, updatedAt],
  );
  const [row] = await sql.all<{ revision: number }>('SELECT revision FROM songs WHERE id = ?', [valid.id]);
  return row?.revision ?? 1;
}

export async function markDeleted(sql: SqlConnection, id: string, at: string): Promise<void> {
  await sql.run('UPDATE songs SET deleted_at = ?, revision = revision + 1 WHERE id = ? AND deleted_at IS NULL', [at, id]);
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

    /** Saves the whole song and returns its new revision. */
    save: (song: SongDoc): Promise<number> => database.transaction((sql) => writeSong(sql, song, now().toISOString())),

    /** Saves a new song together with its view settings. */
    add: (song: SongDoc, view: SongViewPrefs): Promise<void> =>
      database.transaction(async (sql) => {
        await writeSong(sql, song, now().toISOString());
        await writeSongView(sql, song.id, view);
      }),

    /** Marks a song as deleted. Its data stays in the database. */
    remove: (id: string): Promise<void> => database.transaction((sql) => markDeleted(sql, id, now().toISOString())),
  };
}

export type SongRepository = ReturnType<typeof createSongRepository>;
