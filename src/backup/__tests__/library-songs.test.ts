// Written from "Your own songs" in PLAN.md. The songs here are made up.
import { writeBackup, type Backup } from '@/backup/format';
import { loadOwnSongs, missingSongs } from '@/backup/library-songs';
import { planRestore, type LibrarySong } from '@/backup/plan-restore';
import { DEFAULT_PREFS, DEFAULT_VIEW } from '@/settings/prefs';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import type { SongDoc } from '@/song/schema';

const mockFile: { content: unknown } = { content: {} };
jest.mock('own-songs', () => mockFile.content, { virtual: true });

const { lastExportAt: _, ...settings } = DEFAULT_PREFS;
const DATE = '2026-03-01T08:30:00.000Z';
const own: Backup = { createdAt: DATE, settings, songs: [lyricsSample, instrumentalSample].map((song) => ({ updatedAt: DATE, view: DEFAULT_VIEW, song })) };
const inLibrary = (song: SongDoc, deleted = false): LibrarySong => ({ id: song.id, updatedAt: DATE, view: DEFAULT_VIEW, deleted, song });
const changed: SongDoc = { ...lyricsSample, meta: { ...lyricsSample.meta, title: 'My own title' } };
const newId = () => { throw new Error('No song may be doubled.'); };

/** What the app does: the songs in the list are the ones that aren't deleted. */
const add = (library: LibrarySong[]) => {
  const missing = missingSongs(own, library.filter(({ deleted }) => !deleted));
  return missing && planRestore(library, missing, 'merge', newId);
};

beforeEach(() => jest.resetModules());

describe('songs that come with the app', () => {
  test('are read from the file', () => {
    mockFile.content = JSON.parse(writeBackup(own));
    expect(loadOwnSongs()?.songs.map(({ song }) => song)).toEqual([lyricsSample, instrumentalSample]);
  });

  test.each([['an empty object', {}], ['nothing', undefined], ['no songs', JSON.parse(writeBackup({ ...own, songs: [] }))]])('are null in a build with %s', (_name, content) => {
    mockFile.content = content;
    expect(loadOwnSongs()).toBeNull();
    expect(missingSongs(null, [])).toBeNull();
  });

  test('are all added to an empty library, and the settings stay', () => {
    const plan = add([]);
    expect(plan?.write.map(({ reason, song }) => [reason, song.id])).toEqual([['added', lyricsSample.id], ['added', instrumentalSample.id]]);
    expect(plan?.settings).toBeNull();
    expect(plan?.remove).toEqual([]);
  });

  test('leave a song alone that was changed in the app', () => {
    expect(add([inLibrary(changed)])?.write.map(({ song }) => song.id)).toEqual([instrumentalSample.id]);
  });

  test('leave a song alone that the app cannot read', () => {
    expect(add([{ ...inLibrary(lyricsSample), song: null }])?.write.map(({ song }) => song.id)).toEqual([instrumentalSample.id]);
  });

  test('bring back a deleted song under its own ID', () => {
    expect(add([inLibrary(changed, true), inLibrary(instrumentalSample)])?.write).toEqual([{ ...own.songs[0], reason: 'added' }]);
  });

  test('are not offered when the library has them all', () => {
    expect(add([inLibrary(lyricsSample), inLibrary(instrumentalSample)])).toBeNull();
  });
});
