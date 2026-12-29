// Written from the "Chord charts", "Limits", "Timing", "Guitar tabs: bars and tunings", "Lines and sections", "Undo",
// "Transpose", "What a song shows" and "Chords entered in another key" rules in PLAN.md, not from the code.
import { formatChord, parseChord } from '@/music/chord';
import { beatName, chartPlaces } from '@/music/chart-places';
import { createTransposer, pitchOf, storeChord } from '@/music/transpose';
import { DEFAULT_VIEW, type Instrument, type Layers } from '@/settings/prefs';
import { chordsOf } from '@/song/chords-of';
import { copy, move, remove } from '@/song/edit';
import { addBar, clearBar, copyBar, deleteBar } from '@/song/edit-bars';
import { addChart, chartChordAt, deleteChartChord, findChart, newChart, putChartChord } from '@/song/edit-chart';
import { change, redo, startHistory, undo } from '@/song/history';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import { songSchema, type ChartBlock, type Chord, type SongDoc, type TabBlock, type TimeSignature } from '@/song/schema';
import { showSong } from '@/song/shown';
import { readSong } from '@/song/upgrade';
import { partsOf, viewsFor, withView } from '@/song/view';

const fourFour: TimeSignature = { beats: 4, unit: 4 };
const threeFour: TimeSignature = { beats: 3, unit: 4 };
const sixEight: TimeSignature = { beats: 6, unit: 8 };
const sevenEight: TimeSignature = { beats: 7, unit: 8 };
const twelveEight: TimeSignature = { beats: 12, unit: 8 };
const twoTwo: TimeSignature = { beats: 2, unit: 2 };

const every = (step: number, count: number) => Array.from({ length: count }, (_, i) => i * step);
const halves = (count: number) => Array.from({ length: count }, (_, i) => `${Math.floor(i / 2) + 1}${i % 2 ? '½' : ''}`);
const beats = (count: number) => Array.from({ length: count }, (_, i) => `${i + 1}`);
/** "4/4 has 8 places, 3/4 has 6, 6/8 has 6 and 7/8 has 7." */
const METERS: [string, TimeSignature, number[], string[]][] = [
  ['4/4', fourFour, every(240, 8), halves(8)],
  ['3/4', threeFour, every(240, 6), halves(6)],
  ['6/8', sixEight, every(240, 6), beats(6)],
  ['7/8', sevenEight, every(240, 7), beats(7)],
  ['12/8', twelveEight, every(240, 12), beats(12)],
  ['2/2', twoTwo, every(480, 4), halves(4)],
];

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

const ids = (prefix = 'x') => {
  let count = 0;
  return () => `${prefix}${++count}`;
};
const fresh = ids('f');
const chord = (name: string): Chord => parseChord(name) as Chord;
type Mark = [tick: number, name: string];
const chartBlock = (id: string, bars: Mark[][], timeSignature = fourFour): ChartBlock => ({
  type: 'chart',
  id,
  timeSignature: { ...timeSignature },
  measures: bars.map((marks, m) => ({
    id: `${id}-m${m + 1}`,
    chords: marks.map(([tick, name], c) => ({ id: `${id}-m${m + 1}-c${c + 1}`, tick, chord: chord(name) })),
  })),
});

const tab: TabBlock = {
  type: 'tab',
  id: 'T',
  timeSignature: { beats: 4, unit: 4 },
  tuning: [64, 59, 55, 50, 45, 40],
  measures: [{ id: 'T-m1', notes: [] }],
};

/** Sections s1 (lines l1, l2), s2 (chart C, line l3, tab T, chart D) and s3 (named, empty). Frozen. */
function songWith(bars: Mark[][] = [[[0, 'Am']], []], meter = fourFour): SongDoc {
  return freeze({
    ...structuredClone(lyricsSample),
    meta: { ...structuredClone(lyricsSample.meta), timeSignature: { ...meter } },
    sections: [
      { id: 's1', label: 'Verse', blocks: [lineFromMarkup('l1', '[Am]One'), lineFromMarkup('l2', 'two')] },
      {
        id: 's2',
        label: '',
        blocks: [chartBlock('C', bars, meter), lineFromMarkup('l3', 'three'), structuredClone(tab), chartBlock('D', [[[0, 'G']]], meter)],
      },
      { id: 's3', label: 'Empty', blocks: [] },
    ],
  });
}

const valid = (song: SongDoc) => expect(songSchema.safeParse(song).error?.issues ?? []).toEqual([]);
const chartIn = (song: SongDoc, id = 'C') => {
  const found = song.sections.flatMap((s) => s.blocks).find((b) => b.id === id);
  if (found?.type !== 'chart') throw new Error(`no chart ${id}`);
  return found;
};
/** Each bar as "tick:Name" in time order. */
const bars = (song: SongDoc, id = 'C') =>
  chartIn(song, id).measures.map((m) =>
    [...m.chords].sort((a, b) => a.tick - b.tick).map((c) => `${c.tick}:${formatChord(c.chord)}`).join(' '),
  );
const barIds = (song: SongDoc, id = 'C') => chartIn(song, id).measures.map((m) => m.id);
const blockIds = (song: SongDoc) => song.sections.map((s) => s.blocks.map((b) => b.id));
const at = (tick: number, bar = 1) => ({ barId: `C-m${bar}`, tick });
const put = (song: SongDoc, tick: number, name: string, bar = 1, newId = fresh) =>
  freeze(putChartChord(song, 'C', at(tick, bar), chord(name), newId));
/** Every ID in a value, in order. */
const allIds = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([k, v]) => (k === 'id' && typeof v === 'string' ? [v] : allIds(v)))
    : [];
const withoutIds = (value: unknown) => JSON.parse(JSON.stringify(value, (k, v) => (k === 'id' ? undefined : v)));

test('the fixture of these tests is a valid song', () => valid(songWith()));

describe('places in a bar', () => {
  test.each(METERS)('%s: the beats, and the points between them unless the lower number is 8 or 16', (_n, meter, ticks, names) => {
    expect(chartPlaces(meter)).toEqual(ticks);
    expect(ticks.map((t) => beatName(t, meter))).toEqual(names);
  });

  test('x/16 has beats only, x/1 has halves too', () => {
    expect(chartPlaces({ beats: 5, unit: 16 })).toEqual(every(120, 5));
    expect(chartPlaces({ beats: 2, unit: 1 })).toEqual(every(960, 4));
    expect(beatName(960, { beats: 2, unit: 1 })).toBe('1½');
  });

  test.each(METERS)('%s: a chord can be put at every place and nowhere else', (_n, meter, ticks) => {
    let song = songWith([[]], meter);
    for (const tick of ticks) song = put(song, tick, 'C');
    expect(chartIn(song).measures[0]!.chords).toHaveLength(ticks.length);
    valid(song);
    const empty = songWith([[]], meter);
    const length = (meter.beats * 1920) / meter.unit;
    const step = ticks[1]!;
    for (const tick of [-step, -1, 1, step / 2, step - 1, step + 1, length - 1, length, length + step, step * 1.5])
      expect(putChartChord(empty, 'C', at(tick), chord('C'), fresh)).toBe(empty);
  });
});

describe('a new chart', () => {
  test.each(METERS)('%s: four empty bars and the time signature, a copy of it', (_n, meter) => {
    const chart = newChart(freeze({ ...meter }), ids());
    expect(chart.type).toBe('chart');
    expect(chart.timeSignature).toEqual(meter);
    expect(chart.measures.map((m) => m.chords)).toEqual([[], [], [], []]);
    expect(new Set(allIds(chart)).size).toBe(5);
  });

  test.each<[string, string | null, string[][]]>([
    ['below the chosen line', 'l1', [['l1', 'NEW', 'l2'], ['C', 'l3', 'T', 'D'], []]],
    ['below the chosen tab', 'T', [['l1', 'l2'], ['C', 'l3', 'T', 'NEW', 'D'], []]],
    ['below the chosen chart', 'C', [['l1', 'l2'], ['C', 'NEW', 'l3', 'T', 'D'], []]],
    ['to the end of the chosen section', 's1', [['l1', 'l2', 'NEW'], ['C', 'l3', 'T', 'D'], []]],
    ['into an empty chosen section', 's3', [['l1', 'l2'], ['C', 'l3', 'T', 'D'], ['NEW']]],
    ['into a new section when nothing is chosen', null, [['l1', 'l2'], ['C', 'l3', 'T', 'D'], [], ['NEW']]],
  ])('goes %s', (_n, chosen, expected) => {
    const song = songWith([[]], sevenEight);
    const next = addChart(song, chosen, ids());
    const known = new Set(allIds(song));
    const added = next.sections.flatMap((s) => s.blocks).find((b) => !known.has(b.id))!;
    expect(blockIds(next).map((s) => s.map((id) => (id === added.id ? 'NEW' : id)))).toEqual(expected);
    expect(chartIn(next, added.id).timeSignature).toEqual(sevenEight);
    expect(chartIn(next, added.id).measures.map((m) => m.chords)).toEqual([[], [], [], []]);
    if (chosen === null) expect(next.sections[3]!.label).toBe('');
    valid(next);
  });

  test('"Changing the song\'s setting later affects new blocks only"', () => {
    const song = songWith([[[0, 'C']]]);
    const changed = freeze({ ...song, meta: { ...song.meta, timeSignature: { ...threeFour } } });
    const next = addChart(changed, null, ids());
    expect(chartIn(next).timeSignature).toEqual(fourFour);
    expect(next.sections[3]!.blocks[0]).toMatchObject({ type: 'chart', timeSignature: threeFour });
  });
});

describe('finding charts and chords', () => {
  const song = songWith([[[0, 'C'], [960, 'G']], [[240, 'F']]]);

  test('findChart', () => {
    expect(findChart(song, 'C')).toBe(chartIn(song));
    expect(findChart(song, 'D')).toBe(chartIn(song, 'D'));
    for (const id of [null, 'nope', 'l1', 's2', 'T', 'C-m1', 'C-m1-c1']) expect(findChart(song, id)).toBeUndefined();
  });

  test('chartChordAt is the chord that starts exactly there', () => {
    const chart = chartIn(song);
    expect(chartChordAt(chart, at(0))?.id).toBe('C-m1-c1');
    expect(chartChordAt(chart, at(960))?.id).toBe('C-m1-c2');
    expect(chartChordAt(chart, at(240, 2))?.id).toBe('C-m2-c1');
    for (const place of [at(240), at(1200), at(0, 2), { barId: 'nope', tick: 0 }, { barId: 'D-m1', tick: 0 }])
      expect(chartChordAt(chart, place)).toBeUndefined();
  });
});

describe('putting and deleting chords', () => {
  test('"A chord put at an empty place is added there"', () => {
    const next = put(songWith(), 1680, 'F#m7b5/C#', 2, ids());
    expect(bars(next)).toEqual(['0:Am', '1680:F#m7b5/C#']);
    expect(chartIn(next).measures[1]!.chords[0]!.id).toBe('x1');
    valid(next);
  });

  test('"At a place that has a chord, it replaces that chord", which keeps its ID', () => {
    const next = put(songWith([[[0, 'Am'], [960, 'F']]]), 960, 'G/H');
    expect(chartIn(next).measures[0]!.chords).toHaveLength(2);
    expect(chartChordAt(chartIn(next), at(960))).toEqual({ id: 'C-m1-c2', tick: 960, chord: chord('G/H') });
    valid(next);
  });

  test.each<[string, string, string]>([
    ['root', 'C', 'D'],
    ['suffix', 'C', 'Cm'],
    ['a bass added', 'C', 'C/E'],
    ['a bass removed', 'C/E', 'C'],
    ['chord to text', 'C', 'N.C.'],
    ['text to chord', 'N.C.', 'C'],
    ['other text', 'N.C.', 'x2'],
  ])('a different %s replaces the chord', (_n, before, after) => {
    expect(bars(put(songWith([[[0, before]]]), 0, after))).toEqual([`0:${after}`]);
  });

  test.each(['Am', 'F#m7b5/C#', 'N.C.'])('the same chord again (%s) changes nothing', (name) => {
    const song = songWith([[[0, name]]]);
    expect(putChartChord(song, 'C', at(0), chord(name), fresh)).toBe(song);
  });

  test.each<[string, string, { barId: string; tick: number }]>([
    ['an unknown chart', 'nope', at(0)],
    ['a tab', 'T', { barId: 'T-m1', tick: 0 }],
    ['a line', 'l1', at(0)],
    ['an unknown bar', 'C', { barId: 'nope', tick: 0 }],
    ['a bar of another chart', 'C', { barId: 'D-m1', tick: 0 }],
    ['a tick that is not a place', 'C', at(120)],
    ['the end of the bar', 'C', at(1920)],
    ['before the bar', 'C', at(-240)],
  ])('%s: put and delete change nothing', (_n, chart, place) => {
    const song = songWith();
    expect(putChartChord(song, chart, place, chord('E'), fresh)).toBe(song);
    expect(deleteChartChord(song, chart, place)).toBe(song);
  });

  test('deleting removes that chord only', () => {
    const song = songWith([[[0, 'C'], [960, 'G']], [[0, 'F']]]);
    const next = freeze(deleteChartChord(song, 'C', at(960)));
    expect(bars(next)).toEqual(['0:C', '0:F']);
    expect(deleteChartChord(next, 'C', at(960))).toBe(next);
    valid(next);
  });
});

describe('bars', () => {
  const song = () => songWith([[[0, 'C'], [960, 'N.C.']], [[0, 'G']]]);

  test.each<[string, string | null, string[]]>([
    ['after the first', 'C-m1', ['C-m1', 'x1', 'C-m2']],
    ['after the last', 'C-m2', ['C-m1', 'C-m2', 'x1']],
    ['at the end', null, ['C-m1', 'C-m2', 'x1']],
  ])('an empty bar is added %s', (_n, after, expected) => {
    const next = addBar(song(), 'C', after, ids());
    expect(barIds(next)).toEqual(expected);
    expect(chartIn(next).measures.find((m) => m.id === 'x1')!.chords).toEqual([]);
    valid(next);
  });

  test('a copied bar goes directly after the original, with new IDs', () => {
    const before = song();
    const next = copyBar(before, 'C', 'C-m1', ids());
    expect(bars(next)).toEqual(['0:C 960:N.C.', '0:C 960:N.C.', '0:G']);
    expect(chartIn(next).measures[0]).toEqual(chartIn(before).measures[0]);
    expect(barIds(next)[2]).toBe('C-m2');
    const old = new Set(allIds(before));
    for (const id of allIds(chartIn(next).measures[1])) expect(old.has(id)).toBe(false);
    valid(next);
  });

  test('clearing deletes the chords, also in the last bar that is left', () => {
    const next = freeze(clearBar(song(), 'C', 'C-m1'));
    expect(bars(next)).toEqual(['', '0:G']);
    expect(barIds(next)).toEqual(['C-m1', 'C-m2']);
    expect(clearBar(next, 'C', 'C-m1')).toBe(next);
    const one = songWith([[[0, 'C']]]);
    expect(bars(clearBar(one, 'C', 'C-m1'))).toEqual(['']);
    valid(next);
  });

  test('a bar can be deleted, but not the last one', () => {
    const next = freeze(deleteBar(song(), 'C', 'C-m1'));
    expect(barIds(next)).toEqual(['C-m2']);
    expect(bars(next)).toEqual(['0:G']);
    expect(deleteBar(next, 'C', 'C-m2')).toBe(next);
    valid(next);
  });

  test('unknown bars and blocks change nothing', () => {
    const s = song();
    for (const [block, bar] of [['C', 'nope'], ['C', 'D-m1'], ['nope', 'C-m1'], ['D', 'C-m1']] as const) {
      expect(copyBar(s, block, bar, fresh)).toBe(s);
      expect(clearBar(s, block, bar)).toBe(s);
      expect(deleteBar(s, block, bar)).toBe(s);
    }
    for (const block of ['nope', 'l1']) expect(addBar(s, block, null, fresh)).toBe(s);
  });
});

describe('copy, move and remove', () => {
  const song = () => songWith([[[0, 'C'], [960, 'N.C.']], []]);

  test('a copied chart goes directly below, with new IDs', () => {
    const before = song();
    const next = copy(before, 'C', ids());
    expect(next.sections[1]!.blocks).toHaveLength(5);
    const [original, copied] = next.sections[1]!.blocks;
    expect(original).toEqual(chartIn(before));
    expect(withoutIds(copied)).toEqual(withoutIds(original));
    const old = new Set(allIds(before));
    for (const id of allIds(copied)) expect(old.has(id)).toBe(false);
    valid(next);
  });

  test('a copied section with charts gets new IDs everywhere', () => {
    const before = song();
    const next = copy(before, 's2', ids());
    expect(next.sections).toHaveLength(4);
    expect(withoutIds(next.sections[2])).toEqual(withoutIds(next.sections[1]));
    const old = new Set(allIds(before));
    for (const id of allIds(next.sections[2])) expect(old.has(id)).toBe(false);
    valid(next);
  });

  test.each<[string, (s: SongDoc) => SongDoc, string[][]]>([
    ['swaps with the neighbour', (s) => move(s, 'C', 1), [['l1', 'l2'], ['l3', 'C', 'T', 'D'], []]],
    ['first block to the end of the section above', (s) => move(s, 'C', -1), [['l1', 'l2', 'C'], ['l3', 'T', 'D'], []]],
    ['last block to the start of the section below', (s) => move(s, 'D', 1), [['l1', 'l2'], ['C', 'l3', 'T'], ['D']]],
    ['a section with charts moves whole', (s) => move(s, 's2', -1), [['C', 'l3', 'T', 'D'], ['l1', 'l2'], []]],
    ['remove a chart', (s) => remove(s, 'C'), [['l1', 'l2'], ['l3', 'T', 'D'], []]],
    ['remove a section with charts', (s) => remove(s, 's2'), [['l1', 'l2'], []]],
  ])('%s', (_n, edit, expected) => {
    const next = edit(song());
    expect(blockIds(next)).toEqual(expected);
    valid(next);
  });

  test('an unnamed section disappears with its only chart; a named one stays', () => {
    const base = song();
    const make = (label: string) => freeze({ ...base, sections: [{ id: 's', label, blocks: [chartBlock('C', [[]])] }] });
    expect(remove(make(''), 'C').sections).toEqual([]);
    expect(remove(make('Intro'), 'C').sections).toEqual([{ id: 's', label: 'Intro', blocks: [] }]);
  });
});

describe('Undo', () => {
  test('every chart change is one step, and undo and redo give the same songs back', () => {
    const edits: ((s: SongDoc) => SongDoc)[] = [
      (s) => put(s, 480, 'E'),
      (s) => put(s, 480, 'Em'),
      (s) => deleteChartChord(s, 'C', at(480)),
      (s) => addBar(s, 'C', null, fresh),
      (s) => copyBar(s, 'C', 'C-m1', fresh),
      (s) => clearBar(s, 'C', 'C-m1'),
      (s) => deleteBar(s, 'C', 'C-m1'),
      (s) => copy(s, 'C', fresh),
      (s) => move(s, 'C', 1),
      (s) => addChart(s, null, fresh),
      (s) => remove(s, 'C'),
    ];
    const songs = [songWith()];
    let history = startHistory(songs[0]!);
    for (const edit of edits) {
      const next = freeze(edit(history.present));
      expect(next).not.toBe(history.present);
      valid(next);
      songs.push(next);
      history = change(history, next);
    }
    // "A change that leaves the song as it was is not a step."
    expect(change(history, deleteChartChord(history.present, 'C', at(0)))).toBe(history);
    for (let i = songs.length - 2; i >= 0; i--) {
      history = undo(history);
      expect(history.present).toBe(songs[i]);
    }
    expect(undo(history)).toBe(history);
    for (let i = 1; i < songs.length; i++) {
      history = redo(history);
      expect(history.present).toBe(songs[i]);
    }
    expect(redo(history)).toBe(history);
  });
});

describe('the schema', () => {
  const only = (chart: unknown) => ({ ...lyricsSample, sections: [{ id: 's', label: '', blocks: [chart] }] });
  const accepts = (chart: unknown) => songSchema.safeParse(only(chart)).success;

  test.each(METERS)('%s: accepts chords at every place, and empty bars', (_n, meter, ticks) => {
    expect(accepts(chartBlock('C', [ticks.map((t): Mark => [t, 'C']), []], meter))).toBe(true);
  });

  test.each(METERS)('%s: refuses a chord outside its bar', (_n, meter) => {
    const length = (meter.beats * 1920) / meter.unit;
    for (const tick of [length, length + 240, -240]) expect(accepts(chartBlock('C', [[[tick, 'C']]], meter))).toBe(false);
  });

  test('refuses two chords at one time', () => {
    expect(accepts(chartBlock('C', [[[240, 'C'], [240, 'G']]]))).toBe(false);
    expect(accepts(chartBlock('C', [[[240, 'C']], [[240, 'G']]]))).toBe(true);
  });

  test('refuses an ID used twice', () => {
    const chart = chartBlock('C', [[[0, 'C']], [[0, 'G']]]);
    const [a, b] = chart.measures;
    expect(accepts(chart)).toBe(true);
    expect(accepts({ ...chart, measures: [a, { ...b, id: a!.id }] })).toBe(false);
    expect(accepts({ ...chart, measures: [a, { ...b, chords: [{ ...b!.chords[0]!, id: a!.chords[0]!.id }] }] })).toBe(false);
    expect(accepts({ ...chart, id: a!.id })).toBe(false);
    expect(accepts({ ...chart, id: 's' })).toBe(false);
  });

  test.each(METERS)('%s: a saved song with a chart comes back identical', (_n, meter, ticks) => {
    const song = songWith([ticks.map((t, i): Mark => [t, ['C', 'Bbm7/Db', 'N.C.'][i % 3]!]), []], meter);
    expect(readSong(JSON.parse(JSON.stringify(song)))).toEqual({ status: 'ok', song });
  });

  test('"Older songs open unchanged"', () => {
    expect(readSong(freeze({ ...structuredClone(lyricsSample), schemaVersion: 2 }))).toEqual({ status: 'ok', song: lyricsSample });
  });
});

describe('the chords of a song', () => {
  test('chordsOf lists words and charts in document order', () => {
    const song = songWith([[[0, 'C'], [960, 'N.C.']], [[0, 'Bb']]]);
    expect(chordsOf(song).map((c) => formatChord(c))).toEqual(['Am', 'C', 'N.C.', 'Bb', 'G']);
  });

  test('a song without chords has none', () => {
    const song = freeze({ ...lyricsSample, sections: [{ id: 's', label: '', blocks: [chartBlock('C', [[], []])] }] });
    expect(chordsOf(song)).toEqual([]);
  });
});

/** A song with only a chart, one chord per bar. */
const chartSong = (names: string[], key?: string, capo = 0): SongDoc =>
  freeze({
    ...structuredClone(lyricsSample),
    meta: { ...lyricsSample.meta, key, capo },
    sections: [{ id: 's', label: 'A', blocks: [chartBlock('C', names.map((n): Mark[] => [[0, n]]))] }],
  });

describe('transposing chart chords', () => {
  const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const KEYS = [undefined, ...NOTES, ...NOTES.map((n) => `${n}m`)];
  const NAMES = NOTES.flatMap((n, i) => [n, `${n}m7b5`, `${n}/${NOTES[(i + 4) % 12]}`]).concat('Db', 'G#', 'A#', 'N.C.');
  const pitches = (c: Chord) => ('text' in c ? c : [pitchOf(c.root), c.suffix, c.bass === undefined ? null : pitchOf(c.bass)]);

  test('there and back in all keys gives the same pitches', () => {
    const wrong: string[] = [];
    for (const key of KEYS) {
      const song = chartSong(NAMES, key);
      for (let shift = -11; shift <= 11; shift++) {
        const t = createTransposer(song, shift);
        for (const name of NAMES) {
          const c = chord(name);
          const entered = t.chord(storeChord(song, c, shift));
          const back = storeChord(song, t.chord(c), shift);
          for (const [way, result] of [['entered', entered], ['shown', back]] as const)
            if (JSON.stringify(pitches(result)) !== JSON.stringify(pitches(c))) wrong.push(`${key} ${shift} ${name} ${way}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test.each<[string, string[], string | undefined, string]>([
    ['flats in the chart, no key', ['Db', 'Ab'], undefined, 'Db'],
    ['sharps in the chart, no key', ['C#', 'G#'], undefined, 'C#'],
    ['a tie, sharps win', ['Db', 'F#'], undefined, 'C#'],
    ['flats in the chart, new key would be none', ['Eb'], undefined, 'Db'],
  ])('charts count in choosing: %s', (_n, names, key, expected) => {
    expect(formatChord(createTransposer(chartSong(names, key), 1).chord(chord('C')))).toBe(expected);
  });

  test('chart chords outnumber the words', () => {
    const base = chartSong(['Db', 'Ab']);
    const song = freeze({ ...base, sections: [...base.sections, { id: 'w', label: '', blocks: [lineFromMarkup('l', '[F#]la')] }] });
    expect(formatChord(createTransposer(song, 1).chord(chord('C')))).toBe('Db');
    expect(formatChord(storeChord(song, chord('C'), 2))).toBe('Bb');
  });
});

const view = (layers: Partial<Layers> = {}, transpose = 0, instrument: Instrument = 'guitar') => ({
  ...DEFAULT_VIEW,
  layers: { ...DEFAULT_VIEW.layers, ...layers },
  transpose,
  instrument,
});

describe('showing a chart', () => {
  const song = chartSong(['G', 'D/F#', 'N.C.', 'B7', 'Bb'], 'G', 3);
  const shownChart = (names: string[]) => ({
    id: 'C',
    chart: {
      id: 'C',
      timeSignature: fourFour,
      measures: names.map((name, i) => ({ id: `C-m${i + 1}`, chords: [{ id: `C-m${i + 1}-c1`, tick: 0, name }] })),
    },
  });
  const expected = (names: string[], label: string | null = 'A') => {
    const { id, chart } = shownChart(names);
    return [{ id: 's', label, lines: [{ id, chart }] }];
  };

  test.each<[number, Instrument, 'english' | 'hungarian', string[]]>([
    [0, 'guitar', 'english', ['G', 'D/F#', 'N.C.', 'B7', 'Bb']],
    [0, 'guitar', 'hungarian', ['G', 'D/F#', 'N.C.', 'H7', 'B']],
    [12, 'guitar', 'english', ['G', 'D/F#', 'N.C.', 'B7', 'Bb']],
    [2, 'guitar', 'english', ['A', 'E/G#', 'N.C.', 'C#7', 'C']],
    [0, 'piano', 'english', ['Bb', 'F/A', 'N.C.', 'D7', 'Db']],
    // C major: the song has one sharp and one flat, so sharps win.
    [2, 'piano', 'english', ['C', 'G/B', 'N.C.', 'E7', 'D#']],
    [2, 'piano', 'hungarian', ['C', 'G/H', 'N.C.', 'E7', 'D#']],
  ])('transpose %i, %s, %s naming', (transpose, instrument, naming, names) => {
    expect(showSong(song, view({}, transpose, instrument), naming).sections).toEqual(expected(names));
  });

  test('with no capo, guitar and piano are the same', () => {
    const plain = chartSong(['G', 'D/F#'], 'G');
    expect(showSong(plain, view({}, 3, 'piano'), 'english').sections).toEqual(showSong(plain, view({}, 3), 'english').sections);
  });

  test('its chords are in the map for the diagrams, each once, without text marks', () => {
    const { chords } = showSong(chartSong(['G', 'D/F#', 'N.C.', 'G']), view({}, 2), 'english');
    expect([...chords.keys()].sort()).toEqual(['A', 'E/G#']);
    expect(chords.get('A')).toMatchObject({ stored: chord('G'), shown: chord('A') });
  });

  test.each(['guitar', 'piano'] as const)('%s: the chart belongs to the layer "Chords", and has its section name', (instrument) => {
    const sections = (layers: Partial<Layers>) => showSong(chartSong(['G'], 'G'), view(layers, 0, instrument), 'english').sections;
    expect(sections({ lyrics: false, tabs: false, piano: false })).toEqual(expected(['G']));
    expect(sections({ labels: false })).toEqual(expected(['G'], null));
    for (const hidden of [sections({ chords: false }), sections({ chords: false, lyrics: false })])
      expect(hidden.flatMap((s) => s.lines)).toEqual([]);
    expect(sections({ chords: false, lyrics: false })).toEqual([]);
  });

  test.each<['lyrics' | 'chords' | 'diagrams' | 'notes', boolean]>([
    ['lyrics', false],
    ['notes', false],
    ['chords', true],
    ['diagrams', true],
  ])('the view %s shows the chart: %s', (name, shows) => {
    const layers = withView(DEFAULT_VIEW.layers, name);
    const lines = showSong(songWith(), view(layers), 'english').sections.flatMap((s) => s.lines);
    expect(lines.some((l) => 'chart' in l)).toBe(shows);
  });

  test('stands between the other blocks, and does not change the song', () => {
    const before = songWith([[[0, 'C'], [1680, 'G']], []], fourFour);
    const second = showSong(before, view(), 'english').sections[1]!;
    expect(second.lines.map((l) => l.id)).toEqual(['C', 'l3', 'T', 'D']);
    expect(second.lines[0]).toEqual({
      id: 'C',
      chart: {
        id: 'C',
        timeSignature: fourFour,
        measures: [
          { id: 'C-m1', chords: [{ id: 'C-m1-c1', tick: 0, name: 'C' }, { id: 'C-m1-c2', tick: 1680, name: 'G' }] },
          { id: 'C-m2', chords: [] },
        ],
      },
    });
  });

  describe('"A song with a chart and without any words doesn\'t offer Lyrics"', () => {
    const chart = chartBlock('C', [[[0, 'C']]]);
    const offered = (...blocks: SongDoc['sections'][number]['blocks']) =>
      viewsFor(partsOf(freeze({ ...lyricsSample, sections: [{ id: 's', label: '', blocks }] })));

    test.each<[string, SongDoc['sections'][number]['blocks']]>([
      ['only a chart', [chart]],
      ['an empty chart', [chartBlock('E', [[]])]],
      ['a chart and a chord-only line', [chart, lineFromMarkup('l', '[Am][F]')]],
      ['a chart and a tab', [chart, tab]],
    ])('%s', (_n, blocks) => {
      const views = offered(...blocks);
      expect(views).not.toContain('lyrics');
      expect(views).toContain('chords');
      expect(views).toContain('diagrams');
      expect(views.includes('notes')).toBe(blocks.includes(tab));
    });

    test('with words it is offered', () => {
      expect(offered(chart, lineFromMarkup('l', 'la'))).toContain('lyrics');
      expect(viewsFor(partsOf(songWith()))).toContain('lyrics');
      expect(viewsFor(partsOf(lyricsSample))).toContain('lyrics');
    });
  });
});

describe('many random edits keep the song valid and follow a simple model', () => {
  test.each(METERS)('%s', (_n, meter, ticks) => {
    let seed = meter.beats * 100 + meter.unit;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const names = ['C', 'Am', 'F#m7b5/C#', 'N.C.'];
    let song = songWith([[], []], meter);
    let model: Map<number, string>[] = [new Map(), new Map()];
    const newId = ids('r');
    for (let i = 0; i < 150; i++) {
      const b = random(model.length);
      const barId = barIds(song)[b]!;
      const tick = ticks[random(ticks.length)]!;
      const before = song;
      let unchanged = false;
      const kind = random(9);
      if (kind < 4) {
        const name = names[random(names.length)]!;
        unchanged = model[b]!.get(tick) === name;
        model[b]!.set(tick, name);
        song = putChartChord(song, 'C', { barId, tick }, chord(name), newId);
      } else if (kind === 4) {
        unchanged = !model[b]!.delete(tick);
        song = deleteChartChord(song, 'C', { barId, tick });
      } else if (kind === 5) {
        model.splice(b + 1, 0, new Map());
        song = addBar(song, 'C', barId, newId);
      } else if (kind === 6) {
        model.splice(b + 1, 0, new Map(model[b]));
        song = copyBar(song, 'C', barId, newId);
      } else if (kind === 7) {
        unchanged = model[b]!.size === 0;
        model[b] = new Map();
        song = clearBar(song, 'C', barId);
      } else {
        unchanged = model.length === 1;
        if (!unchanged) model.splice(b, 1);
        song = deleteBar(song, 'C', barId);
      }
      freeze(song);
      expect(song === before).toBe(unchanged);
      expect(bars(song)).toEqual(model.map((m) => [...m].sort((x, y) => x[0] - y[0]).map(([t, n]) => `${t}:${n}`).join(' ')));
      valid(song);
    }
  });
});
