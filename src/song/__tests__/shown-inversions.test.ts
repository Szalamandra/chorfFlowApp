// Written from "Inversions" and "Chords close together" in PLAN.md.
import { DEFAULT_VIEW, type Inversions } from '@/settings/prefs';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import type { Block, SongDoc } from '@/song/schema';
import { lowestToTell, showSong } from '@/song/shown';

const songOf = (...blocks: Block[]): SongDoc => ({ ...lyricsSample, meta: { ...lyricsSample.meta, capo: 0 }, sections: [{ id: 's', label: '', blocks }] });
const view = (instrument: 'guitar' | 'piano', inversions: Partial<Inversions>, transpose = 0) => ({
  layers: DEFAULT_VIEW.layers,
  transpose,
  instrument,
  inversions: { ...DEFAULT_VIEW.inversions, ...inversions },
  notation: DEFAULT_VIEW.notation,
});
const chart: Block = { type: 'chart', id: 'chart', timeSignature: { beats: 4, unit: 4 }, measures: [{ id: 'm1', chords: [{ id: 'c1', tick: 0, chord: { root: 'C', suffix: '' } }] }] };
const song = songOf(lineFromMarkup('l1', '[C]zimo [G]valu [C/E]pora'), chart);
const E_LOWEST = { C: { lowest: 4 } };
const marks = (shown: ReturnType<typeof showSong>) => shown.sections[0]!.lines.flatMap((line): { name: string; key?: string }[] => ('chords' in line ? line.chords : 'chart' in line ? line.chart.measures[0]!.chords : []));

describe('lowest notes in chord names', () => {
  test('without the switch, names stay as they are, and the diagram tells its lowest note', () => {
    const shown = showSong(song, view('guitar', { guitar: E_LOWEST }), 'english');
    expect(marks(shown).map(({ name }) => name)).toEqual(['C', 'G', 'C/E', 'C']);
    const c = shown.chords.get('C')!;
    expect(c.voicing().guitar?.lowest).toBe('E');
    expect(lowestToTell(c, 'english')).toBe('Lowest note E');
    expect(lowestToTell(shown.chords.get('G')!, 'english')).toBeNull();
    expect(lowestToTell(shown.chords.get('C/E')!, 'english')).toBeNull();
  });

  test('with the switch, the note is added above the words and in charts, and a tap still opens the stored chord', () => {
    const shown = showSong(song, view('guitar', { guitar: E_LOWEST, inNames: true }), 'english');
    expect(marks(shown).map(({ name }) => name)).toEqual(['C/E', 'G', 'C/E', 'C/E']);
    const opened = marks(shown).map(({ name, key = name }) => shown.chords.get(key)?.stored);
    expect(opened).toEqual([
      { root: 'C', suffix: '' },
      { root: 'G', suffix: '' },
      { root: 'C', suffix: '', bass: 'E' },
      { root: 'C', suffix: '' },
    ]);
    expect(lowestToTell(shown.chords.get('C')!, 'english')).toBeNull();
  });

  test('the lowest note moves along with the key, and with Hungarian names', () => {
    const higher = showSong(song, view('guitar', { guitar: E_LOWEST, inNames: true }, 2), 'english');
    expect(marks(higher)[0]!.name).toBe('D/F#');
    const hungarian = showSong(song, view('piano', { piano: { G: { lowest: 4 } }, inNames: true }), 'hungarian');
    expect(marks(hungarian).map(({ name }) => name)).toEqual(['C', 'G/H', 'C/E', 'C']);
  });

  test('guitar and piano have their own choices', () => {
    const shown = showSong(song, view('piano', { guitar: E_LOWEST, inNames: true }), 'english');
    expect(marks(shown)[0]!.name).toBe('C');
  });

  test('the song never changes', () => {
    const before = JSON.stringify(song);
    showSong(song, view('piano', { piano: E_LOWEST, inNames: true, close: true }, 5), 'english');
    expect(JSON.stringify(song)).toBe(before);
  });
});

describe('chords close together', () => {
  const three = songOf(lineFromMarkup('l1', '[C]a [F]b [G]c [C]d'));
  const names = (shown: ReturnType<typeof showSong>) => [...shown.chords.values()].map(({ voicing }) => voicing().piano?.map(({ name }) => name).join(' '));

  test('changes the piano side only', () => {
    expect(names(showSong(three, view('piano', {}), 'english'))).toEqual(['C E G', 'F A C', 'G B D']);
    expect(names(showSong(three, view('piano', { close: true }), 'english'))).toEqual(['C E G', 'C F A', 'B D G']);
    expect(showSong(three, view('guitar', { close: true }), 'english').pianoRange).toBeUndefined();
  });

  test('all keyboards show the same part of the piano, which has every key', () => {
    const shown = showSong(three, view('piano', { close: true }), 'english');
    const keys = [...shown.chords.values()].flatMap(({ voicing }) => voicing().piano!.map(({ midi }) => midi));
    expect(shown.pianoRange).toEqual({ from: Math.min(...keys), to: Math.max(...keys) });
  });

  test('a choice stays, and the names tell the lowest notes', () => {
    const shown = showSong(three, view('piano', { close: true, inNames: true, piano: { F: { lowest: 0 } } }), 'english');
    expect(names(shown)[1]).toBe('F A C');
    expect(marks(shown).map(({ name }) => name)).toEqual(['C', 'F', expect.stringMatching(/^G/), 'C']);
  });
});
