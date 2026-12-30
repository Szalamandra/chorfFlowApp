import { instrumentalSample, lineFromMarkup, lyricsSample } from '../samples';
import { SCHEMA_VERSION, songSchema, ticksPerMeasure, type SongDoc } from '../schema';
import { readSong, upgradeSong } from '../upgrade';

const copy = () => structuredClone(lyricsSample) as SongDoc;
const copyTab = () => structuredClone(instrumentalSample) as SongDoc;

describe('song schema', () => {
  test('accepts both sample songs', () => {
    expect(songSchema.parse(lyricsSample)).toEqual(lyricsSample);
    expect(songSchema.parse(instrumentalSample)).toEqual(instrumentalSample);
  });

  test('knows the length of a measure', () => {
    expect(ticksPerMeasure({ beats: 4, unit: 4 })).toBe(1920);
    expect(ticksPerMeasure({ beats: 6, unit: 8 })).toBe(1440);
  });

  test.each<[string, () => unknown]>([
    ['an empty title', () => ({ ...copy(), meta: { ...copy().meta, title: ' ' } })],
    ['a key that is not a key', () => ({ ...copy(), meta: { ...copy().meta, key: 'H' } })],
    ['a capo above 11', () => ({ ...copy(), meta: { ...copy().meta, capo: 12 } })],
    ['an unknown property', () => ({ ...copy(), extra: 1 })],
    ['a chord outside its line', () => {
      const song = copy();
      song.sections[0]!.blocks = [{ type: 'lyric', id: 'x', text: 'ő', chords: [{ id: 'y', at: 2, chord: { root: 'C', suffix: '' } }] }];
      return song;
    }],
    ['an ID used twice', () => {
      const song = copy();
      song.sections[1]!.id = song.sections[0]!.id;
      return song;
    }],
    ['a note longer than its measure', () => {
      const song = copyTab();
      const block = song.sections[0]!.blocks[0]!;
      if (block.type === 'tab') block.measures[0]!.notes[7]!.durationTicks = 241;
      return song;
    }],
    ['a string the guitar does not have', () => {
      const song = copyTab();
      const block = song.sections[0]!.blocks[0]!;
      if (block.type === 'tab') block.measures[0]!.notes[0]!.string = 7;
      return song;
    }],
  ])('rejects %s', (_name, make) => {
    expect(songSchema.safeParse(make()).success).toBe(false);
  });

  test('allows a chord after the last letter', () => {
    const song = copy();
    song.sections[0]!.blocks = [lineFromMarkup('x', 'ő[G]')];
    expect(songSchema.safeParse(song).success).toBe(true);
  });
});

describe('reading a stored song', () => {
  test('reports problems instead of throwing', () => {
    expect(readSong(lyricsSample)).toEqual({ status: 'ok', song: lyricsSample });
    expect(readSong({ ...lyricsSample, schemaVersion: SCHEMA_VERSION + 1 })).toEqual({ status: 'newer', version: SCHEMA_VERSION + 1 });
    for (const bad of [null, 'text', [], {}, { schemaVersion: 0 }, { schemaVersion: 1 }]) expect(readSong(bad).status).toBe('invalid');
  });

  test.each([1, 2, 3])('a song of version %i is read unchanged, apart from its version', (version) => {
    for (const sample of [lyricsSample, instrumentalSample]) {
      const stored = JSON.stringify({ ...sample, schemaVersion: version });
      expect(readSong(JSON.parse(stored))).toEqual({ status: 'ok', song: { ...sample, schemaVersion: SCHEMA_VERSION } });
    }
  });

  test('a note can be joined to the one before it, as a slur or a slide', () => {
    const song = copyTab();
    const tab = song.sections[0]?.blocks[0];
    if (tab?.type !== 'tab') throw new Error('The sample has no tab.');
    const note = tab.measures[0]?.notes[1];
    if (!note) throw new Error('The sample has no note.');
    for (const link of ['slur', 'slide'] as const) {
      note.link = link;
      expect(readSong(JSON.parse(JSON.stringify(song)))).toEqual({ status: 'ok', song });
    }
    note.link = 'bend' as never;
    expect(readSong(song).status).toBe('invalid');
  });

  test('upgrades one version at a time without changing the original', () => {
    const old = { schemaVersion: 1, name: 'x' };
    const upgrades = {
      1: (s: Record<string, unknown>) => ({ ...s, second: true }),
      2: (s: Record<string, unknown>) => ({ ...s, third: s.second }),
    };
    expect(upgradeSong(old, upgrades, 3)).toEqual({ schemaVersion: 3, name: 'x', second: true, third: true });
    expect(old).toEqual({ schemaVersion: 1, name: 'x' });
    expect(() => upgradeSong(old, {}, 2)).toThrow('no upgrade');
  });
});
