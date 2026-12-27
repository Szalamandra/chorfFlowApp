/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import { DEFAULT_VIEW } from '@/settings/prefs';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import type { SongDoc } from '@/song/schema';

import { Database, type SqlConnection } from '../database';
import { migrate } from '../migrations';
import { createPrefsRepository } from '../prefs-repository';
import { createSongRepository } from '../song-repository';

function connect(sqlite: DatabaseSync): SqlConnection {
  return {
    exec: async (sql) => sqlite.exec(sql),
    run: async (sql, values = []) => void sqlite.prepare(sql).run(...values),
    all: async <Row>(sql: string, values: (string | number | null)[] = []) => sqlite.prepare(sql).all(...values) as Row[],
  };
}

async function setUp() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const database = new Database(connect(sqlite));
  await migrate(database);
  let minute = 0;
  const songs = createSongRepository(database, () => new Date(Date.UTC(2026, 0, 1, 0, minute++)));
  return { sqlite, database, songs, prefs: createPrefsRepository(database) };
}

const retitled = (song: SongDoc, title: string): SongDoc => ({ ...song, meta: { ...song.meta, title } });
const storedDoc = (sqlite: DatabaseSync, id: string) => sqlite.prepare('SELECT doc, revision FROM songs WHERE id = ?').get(id);

describe('songs', () => {
  test('come back exactly as they were saved', async () => {
    const { songs } = await setUp();
    for (const song of [lyricsSample, instrumentalSample]) {
      await songs.save(song);
      expect(await songs.load(song.id)).toEqual({ status: 'ok', song });
    }
  });

  test('get a higher revision with every save, and the list follows the document', async () => {
    const { songs } = await setUp();
    expect(await songs.save(lyricsSample)).toBe(1);
    await songs.save(instrumentalSample);
    expect(await songs.save(retitled(lyricsSample, 'Új cím'))).toBe(2);
    expect(await songs.list()).toMatchObject([
      { title: 'Új cím', kind: 'lyrics', key: 'Am', bpm: 84 },
      { title: 'Quiet steps', kind: 'instrumental', key: 'Em' },
    ]);
  });

  test('disappear when deleted, but their data stays', async () => {
    const { songs, sqlite } = await setUp();
    await songs.save(lyricsSample);
    await songs.remove(lyricsSample.id);
    expect(await songs.list()).toEqual([]);
    expect(await songs.load(lyricsSample.id)).toEqual({ status: 'missing' });
    expect(storedDoc(sqlite, lyricsSample.id)).toMatchObject({ doc: JSON.stringify(lyricsSample) });
  });

  test('are not saved when invalid, and the old version stays', async () => {
    const { songs } = await setUp();
    await songs.save(lyricsSample);
    await expect(songs.save(retitled(lyricsSample, ''))).rejects.toThrow();
    expect(await songs.load(lyricsSample.id)).toEqual({ status: 'ok', song: lyricsSample });
  });

  test.each([
    ['damaged', '{"schemaVersion":1,', 'invalid'],
    ['from a newer version', JSON.stringify({ ...lyricsSample, schemaVersion: 99 }), 'newer'],
  ])('are reported and never overwritten when %s', async (_name, doc, status) => {
    const { songs, sqlite } = await setUp();
    await songs.save(lyricsSample);
    sqlite.prepare('UPDATE songs SET doc = ? WHERE id = ?').run(doc, lyricsSample.id);

    expect(await songs.load(lyricsSample.id)).toMatchObject({ status });
    await expect(songs.save(lyricsSample)).rejects.toThrow('was not saved');
    expect(storedDoc(sqlite, lyricsSample.id)).toMatchObject({ doc, revision: 1 });
  });
});

describe('database jobs', () => {
  test('are undone completely when they fail, and later jobs still run', async () => {
    const { database, songs } = await setUp();
    await songs.save(lyricsSample);
    const failing = database.transaction(async (sql) => {
      await sql.run('DELETE FROM songs');
      throw new Error('stopped halfway');
    });
    const next = songs.list();
    await expect(failing).rejects.toThrow('stopped halfway');
    expect(await next).toHaveLength(1);
  });

  test('run one at a time, in order', async () => {
    const { songs } = await setUp();
    const revisions = await Promise.all([1, 2, 3, 4, 5].map((n) => songs.save(retitled(lyricsSample, `Title ${n}`))));
    expect(revisions).toEqual([1, 2, 3, 4, 5]);
    expect((await songs.list())[0]?.title).toBe('Title 5');
  });
});

describe('table setup', () => {
  test('can run again without changing anything', async () => {
    const { database, songs } = await setUp();
    await songs.save(lyricsSample);
    await migrate(database);
    expect(await songs.list()).toHaveLength(1);
  });

  test('is undone completely when a step fails', async () => {
    const sqlite = new DatabaseSync(':memory:');
    const database = new Database(connect(sqlite));
    await expect(migrate(database, ['CREATE TABLE a (x)', 'NOT SQL'])).rejects.toThrow();
    expect(sqlite.prepare('SELECT count(*) AS tables FROM sqlite_master').get()).toEqual({ tables: 0 });
  });

  test('refuses a database from a newer version', async () => {
    const { sqlite, database } = await setUp();
    sqlite.exec('PRAGMA user_version = 99');
    await expect(migrate(database)).rejects.toThrow('newer version');
  });
});

describe('settings', () => {
  test('start with English chord names and are remembered', async () => {
    const { prefs, songs } = await setUp();
    expect(await prefs.loadApp()).toEqual({ chordNaming: 'english', theme: 'dark', countdown: 0, lastExportAt: null });
    await prefs.updateApp({ chordNaming: 'hungarian' });
    expect(await prefs.loadApp()).toEqual({ chordNaming: 'hungarian', theme: 'dark', countdown: 0, lastExportAt: null });
    await prefs.updateApp({ theme: 'light' });
    expect(await prefs.loadApp()).toEqual({ chordNaming: 'hungarian', theme: 'light', countdown: 0, lastExportAt: null });

    await songs.save(lyricsSample);
    expect(await prefs.loadSongView(lyricsSample.id)).toEqual(DEFAULT_VIEW);
    await prefs.saveSongView(lyricsSample.id, { ...DEFAULT_VIEW, transpose: -3, fontSize: 34 });
    expect(await prefs.loadSongView(lyricsSample.id)).toEqual({ ...DEFAULT_VIEW, transpose: -3, fontSize: 34 });
  });

  test('replace only the damaged value with its default', async () => {
    const { prefs, songs, sqlite } = await setUp();
    await songs.save(lyricsSample);
    sqlite.prepare('INSERT INTO song_view_prefs VALUES (?, ?)').run(lyricsSample.id, '{"transpose":"x","fontSize":34}');
    expect(await prefs.loadSongView(lyricsSample.id)).toEqual({ ...DEFAULT_VIEW, fontSize: 34 });
    sqlite.prepare("UPDATE song_view_prefs SET prefs = 'broken'").run();
    expect(await prefs.loadSongView(lyricsSample.id)).toEqual(DEFAULT_VIEW);
  });
});
