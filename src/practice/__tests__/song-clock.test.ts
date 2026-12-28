// Written from "Practice: playing in real time" in PLAN.md.
import { songClock } from '@/practice/song-clock';
import { DEFAULT_VIEW, type PracticePrefs } from '@/settings/prefs';
import type { Block, SongDoc } from '@/song/schema';
import { lyricsSample } from '@/song/samples';
import { showSong } from '@/song/shown';

const words = (id: string): Block => ({ type: 'lyric', id, text: `words ${id}`, chords: [] });
const chart = (id: string, bars: number): Block => ({
  type: 'chart',
  id,
  timeSignature: { beats: 4, unit: 4 },
  measures: Array.from({ length: bars }, (_, i) => ({ id: `${id}-${i}`, chords: [] })),
});
const song = (blocks: Block[], bpm?: number): SongDoc => ({
  ...lyricsSample,
  meta: { ...lyricsSample.meta, bpm },
  sections: [{ id: 's', label: '', blocks }],
});
const clock = (doc: SongDoc, practice: Partial<PracticePrefs> = {}, repeats = true, layers = DEFAULT_VIEW.layers) =>
  songClock(doc, showSong(doc, { ...DEFAULT_VIEW, layers }, 'english').sections, { ...DEFAULT_VIEW.practice, ...practice }, repeats);

const verse = song([words('a'), words('b'), words('c')]);
// a b | a again | c
const timing = { taps: [{ at: 2, line: 'a' }, { at: 12, line: 'b' }, { at: 20, line: 'a' }, { at: 26, line: 'c' }], end: 40, skipped: [] };

describe('the clock of a song', () => {
  test('"Without times, every other song scrolls evenly"', () => {
    expect(clock(verse)).toMatchObject({ clock: 'height', length: 18, estimated: true, tapped: null, hasRepeats: false });
    expect(clock(song([words('a'), chart('b', 4)], 120))).toMatchObject({ clock: 'height', length: 14 });
  });

  test('"Every bar gets its real duration, scaled to the length of the song"', () => {
    expect(clock(song([chart('a', 4), chart('b', 8)], 120))).toMatchObject({ clock: 'bars', length: 24, estimated: true, pace: 1 });
    expect(clock(song([chart('a', 4)], 120), { seconds: 60 })).toMatchObject({ clock: 'bars', length: 60, estimated: false, pace: 7.5 });
  });

  test('"Only a song that shows nothing but bars, and has a BPM, takes exactly as long as its bars"', () => {
    expect(clock(song([chart('a', 1)], 120))).toMatchObject({ length: 2, pace: 1 });
    expect(clock(song([chart('a', 16)], 92)).length).toBeCloseTo((64 * 60) / 92, 9);
    // Without a BPM, it is a guess like any other.
    expect(clock(song([chart('a', 1)]))).toMatchObject({ length: 10, pace: 5 });
    expect(clock(song([words('a'), chart('b', 1)], 97)).length).toBe(10);
  });

  test('"The length includes the repeats that are played"', () => {
    expect(clock(verse, { timing })).toMatchObject({ clock: 'taps', length: 40, tapped: 40, estimated: false, hasRepeats: true, repeats: true });
    expect(clock(verse, { timing }, false)).toMatchObject({ length: 34, tapped: 34, hasRepeats: true, repeats: false });
  });

  test('the choice for one song counts more than the setting', () => {
    expect(clock(verse, { timing, repeats: false }, true).length).toBe(34);
    expect(clock(verse, { timing, repeats: true }, false).length).toBe(40);
  });

  test('faster and slower', () => {
    expect(clock(verse, { timing, pace: 1.5 })).toMatchObject({ length: 60, tapped: 40, pace: 1.5 });
    expect(clock(verse, { timing, pace: 0.5 }, false).length).toBe(17);
  });

  test('"Scroll evenly" does the same for a song with times, and keeps them', () => {
    expect(clock(verse, { timing, follow: false })).toMatchObject({ clock: 'height', length: 18, tapped: null });
  });

  test('hidden lines never change how long the song takes', () => {
    const mixed = song([words('a'), chart('b', 4), words('c')]);
    expect(clock(mixed, { timing }, true, { ...DEFAULT_VIEW.layers, chords: false })).toMatchObject({ clock: 'taps', length: 40 });
  });
});
