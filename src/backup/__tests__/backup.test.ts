// Written from the "Backup file" and "Restore" sections of PLAN.md.
import { readBackup, writeBackup, type Backup, type BackupSong } from '@/backup/format';
import { planRestore, type LibrarySong, type RestorePlan } from '@/backup/plan-restore';
import { DEFAULT_PREFS, DEFAULT_VIEW, type SongViewPrefs } from '@/settings/prefs';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import { SCHEMA_VERSION, type SongDoc } from '@/song/schema';

import starter from '../../../starter/chordflow-starter-library.json';

const { lastExportAt: _, ...SETTINGS } = DEFAULT_PREFS;
const CREATED = '2026-03-10T12:00:00.000Z';
const FILE_DATE = '2026-03-01T08:30:00.000Z';
const APP_DATE = '2026-02-01T08:30:00.000Z';
const FILE_VIEW: SongViewPrefs = { ...DEFAULT_VIEW, transpose: 2, fontSize: 24, instrument: 'piano' };
const APP_VIEW: SongViewPrefs = { ...DEFAULT_VIEW, transpose: -1, fontSize: 18 };

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const retitled = (song: SongDoc, title: string): SongDoc => ({ ...clone(song), meta: { ...clone(song.meta), title } });

const inFile = (song: SongDoc): BackupSong => ({ updatedAt: FILE_DATE, view: { ...FILE_VIEW }, song: clone(song) });

const inApp = (song: SongDoc, extra: Partial<LibrarySong> = {}): LibrarySong => ({
  id: song.id,
  updatedAt: APP_DATE,
  view: { ...APP_VIEW },
  deleted: false,
  song: clone(song),
  ...extra,
});

const backupOf = (...songs: SongDoc[]): Backup => ({
  createdAt: CREATED,
  settings: { ...SETTINGS, chordNaming: 'hungarian', theme: 'light', countdown: 5 },
  songs: songs.map(inFile),
});

function ids() {
  let n = 0;
  return () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
}

/** Applies a plan to a library, as the database would. */
function apply(library: readonly LibrarySong[], plan: RestorePlan): LibrarySong[] {
  const songs = new Map(library.map((s) => [s.id, s]));
  for (const id of plan.remove) songs.delete(id);
  for (const w of plan.write)
    songs.set(w.song.id, { id: w.song.id, updatedAt: w.updatedAt, view: w.view, deleted: false, song: w.song });
  return [...songs.values()];
}

/** The same value with every object's keys in the opposite order. */
function reversedKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reversedKeys) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, inner]) => [key, reversedKeys(inner)]),
  ) as T;
}

const changed = retitled(lyricsSample, 'Changed in the app');

const fileJson = () => JSON.parse(writeBackup(backupOf(lyricsSample, instrumentalSample)));

function readOk(text: string) {
  const result = readBackup(text);
  if (result.status !== 'ok') throw new Error(`Expected ok, got ${JSON.stringify(result)}`);
  return result;
}

describe('backup file', () => {
  test('write then read gives equal data', () => {
    const backup = backupOf(lyricsSample, instrumentalSample);
    const result = readOk(writeBackup(backup));
    expect(result.backup).toEqual(backup);
    expect(result.damaged).toEqual([]);
  });

  test('is one versioned JSON file with date, settings, and songs with date and view', () => {
    const backup = backupOf(lyricsSample);
    expect(JSON.parse(writeBackup(backup))).toEqual({ format: 'chordflow-backup', version: 1, ...backup });
  });

  test('a backup with an empty song list is read', () => {
    const result = readOk(writeBackup(backupOf()));
    expect(result.backup.songs).toEqual([]);
    expect(result.damaged).toEqual([]);
  });

  test.each([
    ['empty text', ''],
    ['not JSON', 'Őszi fény [Am] 🎸'],
    ['cut-off JSON', writeBackup(backupOf(lyricsSample)).slice(0, 200)],
    ['foreign JSON', '{"name":"chordflow","dependencies":{}}'],
    ['an empty object', '{}'],
    ['an array', '[]'],
    ['an array of songs', JSON.stringify([lyricsSample])],
    ['null', 'null'],
    ['a number', '42'],
    ['a string', '"chordflow-backup"'],
    ['a wrong format name', JSON.stringify({ ...fileJson(), format: 'other-backup' })],
  ])('%s is invalid, with a problem', (_name, text) => {
    const result = readBackup(text);
    expect(result.status).toBe('invalid');
    if (result.status === 'invalid') expect(result.problem.length).toBeGreaterThan(0);
  });

  test('a file with a newer format is refused', () => {
    expect(readBackup(JSON.stringify({ ...fileJson(), version: 2 }))).toEqual({ status: 'newer' });
  });

  test('a file with a song from a newer app version is refused as a whole', () => {
    const file = fileJson();
    file.songs[1].song.schemaVersion = SCHEMA_VERSION + 1;
    expect(readBackup(JSON.stringify(file))).toEqual({ status: 'newer' });
  });

  test('a damaged song is named by its title and skipped', () => {
    const file = fileJson();
    file.songs[0].song.meta.capo = 99;
    const result = readOk(JSON.stringify(file));
    expect(result.damaged).toEqual([{ title: 'Őszi fény', problem: expect.any(String) }]);
    expect(result.backup.songs.map((s) => s.song)).toEqual([instrumentalSample]);
  });

  test('a damaged song without a title is still named and skipped', () => {
    const file = fileJson();
    delete file.songs[0].song.meta.title;
    const result = readOk(JSON.stringify(file));
    expect(result.damaged).toHaveLength(1);
    expect(result.damaged[0]?.title).toEqual(expect.any(String));
    expect(result.damaged[0]?.title).not.toBe('');
    expect(result.backup.songs.map((s) => s.song.id)).toEqual([instrumentalSample.id]);
  });

  test('a second song with the same ID counts as damaged', () => {
    const text = writeBackup(backupOf(lyricsSample, retitled(lyricsSample, 'Second')));
    const result = readOk(text);
    expect(result.backup.songs.map((s) => s.song)).toEqual([lyricsSample]);
    expect(result.damaged).toEqual([{ title: 'Second', problem: expect.any(String) }]);
  });

  test('each damaged view setting falls back to its default on its own', () => {
    const file = fileJson();
    file.songs[0].view = { transpose: 'up', fontSize: 24 };
    file.songs[1].view = { transpose: 2, fontSize: null };
    const result = readOk(JSON.stringify(file));
    expect(result.backup.songs.map((s) => s.view)).toEqual([
      { ...DEFAULT_VIEW, transpose: 0, fontSize: 24 },
      { ...DEFAULT_VIEW, transpose: 2, fontSize: 20 },
    ]);
    expect(result.damaged).toEqual([]);
  });

  test.each([
    [{ chordNaming: 'klingon', theme: 'light' }, { ...SETTINGS, theme: 'light' }],
    [{ chordNaming: 'hungarian', theme: 7 }, { ...SETTINGS, chordNaming: 'hungarian' }],
  ])('a damaged settings value falls back on its own: %j', (stored, expected) => {
    const result = readOk(JSON.stringify({ ...fileJson(), settings: stored }));
    expect(result.backup.settings).toEqual(expected);
  });

  test("a damaged song date falls back to the file's date", () => {
    const file = fileJson();
    file.songs[0].updatedAt = 'yesterday';
    const result = readOk(JSON.stringify(file));
    expect(result.backup.songs.map((s) => s.updatedAt)).toEqual([CREATED, FILE_DATE]);
    expect(result.damaged).toEqual([]);
  });
});

describe.each(['merge', 'replace'] as const)('restore, both modes: %s', (mode) => {
  test('a song only in the file is added', () => {
    const plan = planRestore([], backupOf(lyricsSample), mode, ids());
    expect(plan.write).toEqual([{ reason: 'added', song: lyricsSample, updatedAt: FILE_DATE, view: FILE_VIEW }]);
    expect(plan.remove).toEqual([]);
    expect(plan.skipped).toBe(0);
  });

  test.each([
    ['the same content', lyricsSample],
    ['different content', changed],
  ])('a deleted song with %s comes back under its own ID', (_name, stored) => {
    const library = [inApp(stored, { deleted: true })];
    const plan = planRestore(library, backupOf(lyricsSample), mode, ids());
    expect(plan.write).toEqual([{ reason: 'added', song: lyricsSample, updatedAt: FILE_DATE, view: FILE_VIEW }]);
    expect(plan.remove).toEqual([]);
    expect(plan.skipped).toBe(0);
  });

  test('a song the app cannot read is never replaced or removed; the file song becomes a copy', () => {
    const library = [inApp(lyricsSample, { song: null })];
    const plan = planRestore(library, backupOf(lyricsSample), mode, ids());
    const newId = ids()();
    expect(plan.write).toEqual([
      {
        reason: 'copy',
        song: { ...retitled(lyricsSample, 'Őszi fény (from backup)'), id: newId },
        updatedAt: FILE_DATE,
        view: FILE_VIEW,
      },
    ]);
    expect(plan.remove).toEqual([]);
  });

  test('an unreadable song that is not in the file stays', () => {
    const library = [inApp(lyricsSample, { song: null })];
    const plan = planRestore(library, backupOf(instrumentalSample), mode, ids());
    expect(plan.remove).toEqual([]);
    expect(plan.write.map((w) => w.song.id)).toEqual([instrumentalSample.id]);
  });

  test('does not change its input', () => {
    const library = [inApp(changed), inApp(instrumentalSample)];
    const backup = backupOf(lyricsSample);
    const before = clone({ library, backup });
    planRestore(library, backup, mode, ids());
    expect({ library, backup }).toEqual(before);
  });
});

describe('restore: merge', () => {
  test('the same song is skipped, even with another date and view', () => {
    const plan = planRestore([inApp(lyricsSample)], backupOf(lyricsSample), 'merge', ids());
    expect(plan).toEqual({ write: [], skipped: 1, remove: [], settings: null });
  });

  test('key order does not matter for equality', () => {
    const library = [inApp(lyricsSample, { song: reversedKeys(lyricsSample) })];
    const plan = planRestore(library, backupOf(lyricsSample), 'merge', ids());
    expect(plan.write).toEqual([]);
    expect(plan.skipped).toBe(1);
  });

  test('same ID, different content: added as a copy with a new ID and "(from backup)"', () => {
    const plan = planRestore([inApp(changed)], backupOf(lyricsSample), 'merge', ids());
    expect(plan.write).toEqual([
      {
        reason: 'copy',
        song: { ...retitled(lyricsSample, 'Őszi fény (from backup)'), id: ids()() },
        updatedAt: FILE_DATE,
        view: FILE_VIEW,
      },
    ]);
    expect(plan.skipped).toBe(0);
    expect(plan.remove).toEqual([]);
  });

  test('a song only in the app and the app settings are kept', () => {
    const plan = planRestore([inApp(instrumentalSample)], backupOf(lyricsSample), 'merge', ids());
    expect(plan.remove).toEqual([]);
    expect(plan.write.map((w) => w.song.id)).toEqual([lyricsSample.id]);
    expect(plan.settings).toBeNull();
  });

  test.each([
    ['new songs', []],
    ['a changed song', [inApp(changed)]],
    ['an unreadable song', [inApp(lyricsSample, { song: null })]],
    ['a deleted song', [inApp(lyricsSample, { deleted: true })]],
  ])('merging the same file twice adds nothing the second time: %s', (_name, library: LibrarySong[]) => {
    const backup = backupOf(lyricsSample, instrumentalSample);
    const newId = ids();
    const merged = apply(library, planRestore(library, backup, 'merge', newId));
    const again = planRestore(merged, backup, 'merge', newId);
    expect(again.write).toEqual([]);
    expect(again.remove).toEqual([]);
    expect(again.skipped).toBe(2);
  });
});

describe('restore: replace', () => {
  test("the same song is kept, with the file's date and view settings", () => {
    const plan = planRestore([inApp(lyricsSample)], backupOf(lyricsSample), 'replace', ids());
    expect(plan.write).toEqual([{ reason: 'kept', song: lyricsSample, updatedAt: FILE_DATE, view: FILE_VIEW }]);
    expect(plan.remove).toEqual([]);
    expect(plan.skipped).toBe(0);
  });

  test('key order does not matter for equality', () => {
    const library = [inApp(lyricsSample, { song: reversedKeys(lyricsSample) })];
    const plan = planRestore(library, backupOf(lyricsSample), 'replace', ids());
    expect(plan.write.map((w) => w.reason)).toEqual(['kept']);
  });

  test("same ID, different content: the file's version wins", () => {
    const plan = planRestore([inApp(changed)], backupOf(lyricsSample), 'replace', ids());
    expect(plan.write).toEqual([{ reason: 'replaced', song: lyricsSample, updatedAt: FILE_DATE, view: FILE_VIEW }]);
    expect(plan.remove).toEqual([]);
  });

  test('a song only in the app is deleted', () => {
    const plan = planRestore([inApp(instrumentalSample)], backupOf(lyricsSample), 'replace', ids());
    expect(plan.remove).toEqual([instrumentalSample.id]);
  });

  test('app settings are taken from the file', () => {
    const plan = planRestore([], backupOf(lyricsSample), 'replace', ids());
    expect(plan.settings).toEqual({ ...SETTINGS, chordNaming: 'hungarian', theme: 'light', countdown: 5 });
  });
});

describe('the starter library', () => {
  const read = () => {
    const result = readBackup(JSON.stringify(starter));
    if (result.status !== 'ok') throw new Error('The starter file cannot be read.');
    return result;
  };

  test('every song can be read, and every song has chords and its source', () => {
    const { backup, damaged } = read();
    expect(damaged).toEqual([]);
    expect(backup.songs.length).toBe(starter.songs.length);
    for (const { song } of backup.songs) {
      const lines = song.sections.flatMap((section) => section.blocks);
      expect(lines.some((line) => line.type === 'lyric' && line.chords.length > 0)).toBe(true);
      expect(song.meta.links.length).toBeGreaterThan(0);
    }
  });

  test('merging it a second time adds nothing', () => {
    const { backup } = read();
    const library = backup.songs.map(({ song }) => inApp(song));
    expect(planRestore(library, backup, 'merge', ids()).write).toEqual([]);
  });
});
