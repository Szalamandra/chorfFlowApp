/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import { readBackup, type Backup } from '@/backup/format';
import { backupReminder } from '@/backup/reminder';
import { DEFAULT_PREFS, DEFAULT_VIEW, type SongViewPrefs } from '@/settings/prefs';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import type { SongDoc } from '@/song/schema';

import { createBackupRepository } from '../backup-repository';
import { Database, type SqlConnection } from '../database';
import { migrate, MIGRATIONS } from '../migrations';
import { createPrefsRepository } from '../prefs-repository';
import { createSongRepository } from '../song-repository';

type Options = { sqlite?: DatabaseSync; failOn?: (sql: string, values: unknown[]) => boolean };

async function setUp({ sqlite = new DatabaseSync(':memory:'), failOn = () => false }: Options = {}) {
  sqlite.exec('PRAGMA foreign_keys = ON');
  const connection: SqlConnection = {
    exec: async (sql) => sqlite.exec(sql),
    run: async (sql, values = []) => {
      if (failOn(sql, values)) throw new Error('disk full');
      sqlite.prepare(sql).run(...values);
    },
    all: async <Row>(sql: string, values: (string | number | null)[] = []) => sqlite.prepare(sql).all(...values) as Row[],
  };
  const database = new Database(connection);
  await migrate(database);
  let minute = 0;
  let id = 0;
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, minute++));
  return {
    sqlite,
    songs: createSongRepository(database, now),
    prefs: createPrefsRepository(database),
    backups: createBackupRepository(database, now, () => `11111111-1111-4111-8111-${String(++id).padStart(12, '0')}`),
  };
}

const retitled = (song: SongDoc, title: string): SongDoc => ({ ...song, meta: { ...song.meta, title } });
const VIEW: SongViewPrefs = { ...DEFAULT_VIEW, transpose: -3, fontSize: 34, layers: { ...DEFAULT_VIEW.layers, chords: false }, practice: { fontSize: 39, seconds: 225, timing: { taps: [{ at: 1.25, line: 'l1', chord: 'c1' }, { at: 2.5, chord: 'c2' }], end: 9, skipped: ['l2'], recorded: true }, follow: false, pace: 1.1, repeats: false, sound: false, click: true } };

function parsed(text: string): Backup {
  const result = readBackup(text);
  if (result.status !== 'ok') throw new Error(result.status);
  return result.backup;
}

async function filled() {
  const app = await setUp();
  await app.songs.add(lyricsSample, VIEW);
  await app.songs.save(instrumentalSample);
  await app.prefs.updateApp({ chordNaming: 'hungarian', theme: 'light', countdown: 10 });
  return app;
}

const everything = (sqlite: DatabaseSync) =>
  ['songs', 'song_view_prefs', 'app_prefs', 'restore_snapshots'].map((table) => sqlite.prepare(`SELECT * FROM ${table}`).all());

test('export and restore into an empty app give identical songs, dates and settings', async () => {
  const old = await filled();
  const file = parsed((await old.backups.create()).text);
  const fresh = await setUp();
  await fresh.backups.restore(file, 'replace');

  expect(await fresh.songs.list()).toEqual(await old.songs.list());
  for (const song of [lyricsSample, instrumentalSample]) expect(await fresh.songs.load(song.id)).toEqual({ status: 'ok', song });
  expect(await fresh.prefs.loadSongView(lyricsSample.id)).toEqual(VIEW);
  expect(await fresh.prefs.loadApp()).toEqual({ ...DEFAULT_PREFS, chordNaming: 'hungarian', theme: 'light', countdown: 10, lastExportAt: file.createdAt });
  expect({ ...parsed((await fresh.backups.create()).text), createdAt: '' }).toEqual({ ...file, createdAt: '' });
});

test('merging keeps both versions of a changed song, once', async () => {
  const app = await filled();
  const file = parsed((await app.backups.create()).text);
  await app.songs.save(retitled(lyricsSample, 'Changed'));

  await app.backups.restore(file, 'merge');
  expect((await app.songs.list()).map((s) => s.title).sort()).toEqual(['Changed', 'Quiet steps', 'Őszi fény (from backup)']);
  const again = await app.backups.restore(file, 'merge');
  expect(again).toMatchObject({ write: [], remove: [], skipped: 2 });
});

test('replace makes the library match the file, and undo puts everything back', async () => {
  const app = await filled();
  const file = parsed((await app.backups.create()).text);
  await app.songs.save(retitled(lyricsSample, 'Changed'));
  await app.songs.add({ ...lyricsSample, id: '22222222-2222-4222-8222-222222222222' }, VIEW);
  await app.songs.remove(instrumentalSample.id);
  await app.prefs.updateApp({ theme: 'dark' });
  const before = { songs: await app.songs.list(), theme: 'dark' };

  await app.backups.restore(file, 'replace');
  expect((await app.songs.list()).map((s) => s.title).sort()).toEqual(['Quiet steps', 'Őszi fény']);
  expect((await app.prefs.loadApp()).theme).toBe('light');
  expect(await app.backups.lastSnapshot()).toMatchObject({ songs: 2 });

  await app.backups.undoRestore();
  expect({ songs: await app.songs.list(), theme: (await app.prefs.loadApp()).theme }).toEqual(before);
  await app.backups.undoRestore();
  expect((await app.songs.list()).map((s) => s.title).sort()).toEqual(['Quiet steps', 'Őszi fény']);
});

test('only the last three copies are kept', async () => {
  const app = await filled();
  const file = parsed((await app.backups.create()).text);
  for (let i = 0; i < 5; i++) await app.backups.restore(file, 'merge');
  expect(app.sqlite.prepare('SELECT id FROM restore_snapshots ORDER BY id').all().map((row) => row.id)).toEqual([3, 4, 5]);
});

test('a restore that fails halfway changes nothing', async () => {
  const source = await filled();
  const file = parsed((await source.backups.create()).text);
  for (const mode of ['merge', 'replace'] as const) {
    let armed = false;
    const app = await setUp({ failOn: (sql, values) => armed && sql.includes('INSERT INTO songs') && values.includes(instrumentalSample.id) });
    await app.songs.save(retitled(lyricsSample, 'Mine'));
    const before = everything(app.sqlite);
    armed = true;
    await expect(app.backups.restore(file, mode)).rejects.toThrow('disk full');
    expect(everything(app.sqlite)).toEqual(before);
  }
});

test('a stored song the app cannot read survives export, both restores and undo', async () => {
  const app = await filled();
  const file = parsed((await app.backups.create()).text);
  app.sqlite.prepare("UPDATE songs SET doc = '{\"schemaVersion\":99}' WHERE id = ?").run(lyricsSample.id);
  const stored = () => app.sqlite.prepare('SELECT doc, deleted_at FROM songs WHERE id = ?').get(lyricsSample.id);

  expect(await app.backups.create()).toMatchObject({ songs: 1, unreadable: ['Őszi fény'] });
  for (const mode of ['merge', 'replace', 'replace'] as const) await app.backups.restore(file, mode);
  await app.backups.undoRestore();
  expect(stored()).toEqual({ doc: '{"schemaVersion":99}', deleted_at: null });
  expect((await app.songs.list()).map((s) => s.title).sort()).toEqual(['Quiet steps', 'Őszi fény', 'Őszi fény (from backup)']);
});

test('a Phase 1 database opens with its songs and settings', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATIONS[0] ?? '');
  sqlite.exec('PRAGMA user_version = 1');
  sqlite
    .prepare("INSERT INTO songs (id, doc, schema_version, title, kind, updated_at) VALUES (?, ?, 1, 'Őszi fény', 'lyrics', '2025-12-01T00:00:00.000Z')")
    .run(lyricsSample.id, JSON.stringify(lyricsSample));
  sqlite.prepare('INSERT INTO song_view_prefs VALUES (?, ?)').run(lyricsSample.id, JSON.stringify(VIEW));
  sqlite.exec(`INSERT INTO app_prefs VALUES (1, '{"chordNaming":"hungarian"}')`);

  const app = await setUp({ sqlite });
  expect(await app.songs.load(lyricsSample.id)).toEqual({ status: 'ok', song: lyricsSample });
  expect(await app.prefs.loadSongView(lyricsSample.id)).toEqual(VIEW);
  expect(await app.prefs.loadApp()).toEqual({ ...DEFAULT_PREFS, chordNaming: 'hungarian' });
  expect(await app.backups.lastSnapshot()).toBeNull();
});

test('the reminder needs changed songs and an old or missing export', async () => {
  const app = await setUp();
  expect(await app.backups.exportState()).toEqual({ lastExportAt: null, changed: false });
  await app.songs.save(lyricsSample);
  expect(await app.backups.exportState()).toEqual({ lastExportAt: null, changed: true });
  await app.prefs.updateApp({ lastExportAt: '2026-01-02T00:00:00.000Z' });
  expect((await app.backups.exportState()).changed).toBe(false);

  const lastExportAt = '2026-01-01T00:00:00.000Z';
  const on = (day: number) => new Date(Date.UTC(2026, 0, day));
  expect(backupReminder({ lastExportAt: null, changed: false }, on(1))).toBeNull();
  expect(backupReminder({ lastExportAt: null, changed: true }, on(1))).toContain('no backup');
  expect(backupReminder({ lastExportAt, changed: true }, on(15))).toBeNull();
  expect(backupReminder({ lastExportAt, changed: true }, on(16))).toContain('15 days');
  expect(backupReminder({ lastExportAt, changed: false }, on(31))).toBeNull();
});
