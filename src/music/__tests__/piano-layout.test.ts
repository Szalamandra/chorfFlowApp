// Written from the "Guitar tabs: showing them", "Piano notes", "Timing" and "Chords are stored" rules in PLAN.md, not from the code.
import { isBlackKey, noteName } from '@/music/note-names';
import { drawPianoRow, isForTwoHands, layoutPiano } from '@/music/piano-layout';
import type { PianoBlock } from '@/song/schema';

type Note = PianoBlock['measures'][number]['notes'][number];
type Hand = 'L' | 'R';
type Meter = PianoBlock['timeSignature'];
type Row = ReturnType<typeof layoutPiano>[number];
type Pitches = 'used' | 'all';
type NameOf = (midi: number) => { note: string; octave: number };

const fourFour: Meter = { beats: 4, unit: 4 };
const meters: [string, Meter][] = [
  ['4/4', fourFour],
  ['3/4', { beats: 3, unit: 4 }],
  ['6/8', { beats: 6, unit: 8 }],
  ['7/8', { beats: 7, unit: 8 }],
  ['12/8', { beats: 12, unit: 8 }],
];
const bothPitches: Pitches[] = ['used', 'all'];
const widths = [300, 331, 360, 393, 412, 480, 540, 600, 680, 760];
const sizes = [9, 12, 15, 18, 22, 26, 30, 45, 60]; // up to a large practice text on a phone with a font twice as large
const HUGE = 10_000_000; // every bar fits, so there is one row, and one row isn't stretched
const EPSILON = 0.01;
/** Stretching may leave a scale a rounding error below 1. That isn't "drawn smaller". */
const drawnSmaller = (row: Row) => row.scale < 1 - 1e-9;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

const note = (id: string, tick: number, midi: number, durationTicks = 480, hand: Hand = 'R'): Note => ({
  id,
  tick,
  durationTicks,
  midi,
  hand,
});

const pianoOf = (bars: Note[][], timeSignature: Meter = fourFour): PianoBlock =>
  freeze({
    type: 'piano',
    id: 'piano',
    timeSignature: { ...timeSignature },
    measures: bars.map((notes, i) => ({ id: `bar${i}`, notes })),
  });

const barLength = ({ beats, unit }: Meter) => (beats * 1920) / unit;

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bars of very different density, some with one hand only, with chords and 1/16 notes, stored in a random order. */
function randomPiano(seed: number, meter: Meter, { bars = 7, hands = 'both' as 'both' | Hand } = {}): PianoBlock {
  const random = seeded(seed);
  const length = barLength(meter);
  const base = 36 + Math.floor(random() * 36);
  let count = 0;
  return pianoOf(
    Array.from({ length: bars }, () => {
      const density = [0, 0.02, 0.06, 0.15, 0.4][Math.floor(random() * 5)]!;
      const here: Hand[] = hands !== 'both' ? [hands] : ([['R'], ['L'], ['R', 'L'], ['R', 'L']] as Hand[][])[Math.floor(random() * 4)]!;
      const notes: Note[] = [];
      for (let midi = base; midi < base + 14; midi++) {
        let tick = 0;
        while (tick < length) {
          if (random() >= density) {
            tick += 120;
            continue;
          }
          const duration = Math.min(length - tick, 120 * (1 + Math.floor(random() * 6)));
          notes.push(note(`n${count++}`, tick, midi, duration, here[Math.floor(random() * here.length)]!));
          tick += duration;
        }
      }
      return notes.map((n) => [random(), n] as const).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    }),
    meter,
  );
}

/** Every 1/16 holds C#4, one hand after the other, and A#4, under a long low note. */
function fullPiano(meter: Meter): PianoBlock {
  const places = barLength(meter) / 120;
  return pianoOf(
    Array.from({ length: 3 }, (_, bar) => [
      ...Array.from({ length: places }, (__, i) => note(`c${bar}-${i}`, i * 120, 61, 120, (bar * places + i) % 2 ? 'R' : 'L')),
      ...Array.from({ length: places }, (__, i) => note(`a${bar}-${i}`, i * 120, 70, 120, 'R')),
      note(`low${bar}`, 0, 36, barLength(meter), 'L'),
    ]),
    meter,
  );
}

const rowsOf = (piano: PianoBlock, width = 393, size = 15, pitches: Pitches = 'used', maxHeight?: number) =>
  layoutPiano(piano, { width, size, pitches, ...(maxHeight === undefined ? {} : { maxHeight }) });

const parts = (meter: Meter) => [
  randomPiano(1, meter),
  randomPiano(2, meter),
  randomPiano(3, meter, { hands: 'R' }),
  randomPiano(4, meter, { hands: 'L' }),
  fullPiano(meter),
  pianoOf([[], [], [], []], meter),
];

const lanesOf = (row: Row) => row.lanes.map(({ midi, hand }) => ({ midi, hand }));
const keys = (notes: readonly { midi: number; hand: string }[]) => notes.map((n) => `${n.hand}${n.midi}`).sort();

/** "A line for each pitch that occurs in it, from high to low, first for the right hand and then for the left." */
function usedLanes(piano: PianoBlock, row: Row) {
  const stored = piano.measures.flatMap((m) => m.notes);
  const here = row.bars.flatMap((bar) => piano.measures.find((m) => m.id === bar.id)!.notes);
  return (['R', 'L'] as const)
    .filter((hand) => !stored.length || stored.some((n) => n.hand === hand))
    .flatMap((hand): { midi: number | null; hand: Hand | null }[] => {
      const midis = [...new Set(here.filter((n) => n.hand === hand).map((n) => n.midi))].sort((a, b) => b - a);
      return midis.length ? midis.map((midi) => ({ midi, hand })) : [{ midi: null, hand }];
    });
}

/** "A line for every half tone from the lowest to the highest note of the whole part"; C4 to B4 when empty. */
function allLanes(piano: PianoBlock) {
  const midis = piano.measures.flatMap((m) => m.notes.map((n) => n.midi));
  const [low, high] = midis.length ? [Math.min(...midis), Math.max(...midis)] : [60, 71];
  return Array.from({ length: high - low + 1 }, (_, i) => ({ midi: high - i, hand: null }));
}

describe('note names', () => {
  const english = {
    sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
    flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
  };
  /** "H for B, B for B♭". */
  const hungarian = {
    sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'],
    flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'B', 'H'],
  };

  test.each([
    ['english', 'sharp', english.sharp],
    ['english', 'flat', english.flat],
    ['hungarian', 'sharp', hungarian.sharp],
    ['hungarian', 'flat', hungarian.flat],
  ] as const)('the octave of middle C, %s, %s', (naming, accidentals, names) => {
    names.forEach((name, i) => expect(noteName(60 + i, accidentals, naming)).toEqual({ note: name, octave: 4 }));
  });

  test.each([
    [60, 'C', 4], // "C4 is middle C, MIDI number 60."
    [21, 'A', 0],
    [108, 'C', 8],
    [23, 'B', 0],
    [24, 'C', 1],
    [59, 'B', 3],
    [71, 'B', 4],
    [72, 'C', 5],
  ])('MIDI %i is %s%i', (midi, name, octave) => {
    for (const accidentals of ['sharp', 'flat'] as const)
      expect(noteName(midi, accidentals, 'english')).toEqual({ note: name, octave });
  });

  test('"B4 is H4 in Hungarian"', () => {
    expect(noteName(71, 'sharp', 'hungarian')).toEqual({ note: 'H', octave: 4 });
    expect(noteName(70, 'flat', 'hungarian')).toEqual({ note: 'B', octave: 4 });
  });

  test('every key of the piano has the octave of its C', () => {
    for (let midi = 21; midi <= 108; midi++) {
      expect(noteName(midi, 'sharp', 'english')).toEqual({ note: english.sharp[midi % 12], octave: Math.floor(midi / 12) - 1 });
      expect(noteName(midi, 'flat', 'hungarian')).toEqual({ note: hungarian.flat[midi % 12], octave: Math.floor(midi / 12) - 1 });
    }
  });

  test('isBlackKey', () => {
    const keyboard = Array.from({ length: 88 }, (_, i) => 21 + i);
    expect(keyboard.filter(isBlackKey)).toHaveLength(36);
    for (const midi of keyboard) expect([midi, isBlackKey(midi)]).toEqual([midi, [1, 3, 6, 8, 10].includes(midi % 12)]);
  });
});

describe('rows: every bar and note once, in order', () => {
  test.each(meters)('%s: ids, numbers and notes', (_name, meter) => {
    const problems: string[] = [];
    for (const [p, piano] of parts(meter).entries())
      for (const pitches of bothPitches)
        for (const width of widths)
          for (const size of sizes) {
            const at = `part ${p} ${pitches} ${width}/${size}`;
            const rows = rowsOf(piano, width, size, pitches);
            const bars = rows.flatMap((r) => r.bars);
            if (bars.map((b) => b.id).join() !== piano.measures.map((m) => m.id).join()) problems.push(`${at}: wrong bars`);
            if (bars.some((b, i) => b.number !== i + 1)) problems.push(`${at}: wrong bar numbers`);
            bars.forEach((bar, i) => {
              if (keys(bar.notes).join() !== keys(piano.measures[i]?.notes ?? []).join())
                problems.push(`${at}: wrong notes in bar ${i + 1}`);
            });
            for (const row of rows)
              if (row.id !== row.bars[0]?.id || row.size !== size || !(row.lineHeight > 0) || !(row.height > 0))
                problems.push(`${at}: bad row ${row.id}`);
          }
    expect(problems.slice(0, 8)).toEqual([]);
  });
});

describe('lines with only the pitches used (the screen)', () => {
  test.each(meters)('%s: each row of bars has exactly its own pitches, high to low, right hand first', (_name, meter) => {
    for (const piano of parts(meter))
      for (const [width, size] of [[40, 15], [300, 26], [393, 15], [760, 9], [HUGE, 12]] as const)
        for (const row of rowsOf(piano, width, size)) expect(lanesOf(row)).toEqual(usedLanes(piano, row));
  });

  test('an example with both hands, where one pitch is played by both', () => {
    const piano = pianoOf([
      [note('a', 0, 64), note('b', 0, 48, 480, 'L'), note('c', 480, 72), note('d', 960, 60)],
      [note('e', 0, 55, 480, 'L'), note('f', 480, 60, 480, 'L'), note('g', 960, 64)],
    ]);
    const [row, ...rest] = rowsOf(piano, HUGE);
    expect(rest).toEqual([]);
    expect(lanesOf(row!)).toEqual([
      { midi: 72, hand: 'R' },
      { midi: 64, hand: 'R' },
      { midi: 60, hand: 'R' },
      { midi: 60, hand: 'L' },
      { midi: 55, hand: 'L' },
      { midi: 48, hand: 'L' },
    ]);
  });

  test('"A hand without notes in a row of bars keeps one empty line"', () => {
    const piano = pianoOf([[note('a', 0, 48, 480, 'L')], [note('b', 0, 60)], []]);
    const rows = rowsOf(piano, 40); // so narrow that every bar stands alone
    expect(rows.map(lanesOf)).toEqual([
      [{ midi: null, hand: 'R' }, { midi: 48, hand: 'L' }],
      [{ midi: 60, hand: 'R' }, { midi: null, hand: 'L' }],
      [{ midi: null, hand: 'R' }, { midi: null, hand: 'L' }],
    ]);
  });

  test.each(['R', 'L'] as const)('"A hand without any notes in the whole part isn\'t shown" (only %s plays)', (hand) => {
    const piano = pianoOf([[note('a', 0, 60, 480, hand)], [], [note('b', 0, 62, 480, hand)]]);
    const rows = rowsOf(piano, 40);
    expect(rows.map(lanesOf)).toEqual([[{ midi: 60, hand }], [{ midi: null, hand }], [{ midi: 62, hand }]]);
    for (const row of rows) for (const heading of row.headings) expect(heading.hand).toBe(hand);
  });

  test('an empty part shows one empty line for each hand', () => {
    const piano = pianoOf([[], [], [], []]);
    for (const width of [40, 393, HUGE])
      for (const row of rowsOf(piano, width)) {
        expect(lanesOf(row)).toEqual([{ midi: null, hand: 'R' }, { midi: null, hand: 'L' }]);
        expect(row.headings.map((h) => h.hand)).toEqual(['R', 'L']);
      }
  });

  test('with both hands, a heading for the right hand and then for the left, each above its lines', () => {
    const piano = pianoOf([[note('a', 0, 64), note('b', 0, 60), note('c', 0, 48, 480, 'L')], [note('d', 0, 72)]]);
    for (const width of [40, HUGE])
      for (const size of sizes)
        for (const row of rowsOf(piano, width, size)) {
          expect(row.headings.map((h) => h.hand)).toEqual(['R', 'L']);
          const right = row.lanes.filter((l) => l.hand === 'R');
          const left = row.lanes.filter((l) => l.hand === 'L');
          expect(row.headings[0]!.y).toBeGreaterThanOrEqual(0);
          expect(row.headings[0]!.y).toBeLessThanOrEqual(right[0]!.y + EPSILON);
          expect(row.headings[1]!.y).toBeGreaterThan(right[right.length - 1]!.y);
          expect(row.headings[1]!.y).toBeLessThanOrEqual(left[0]!.y + EPSILON);
        }
  });
});

describe('lines for every half tone (a PDF)', () => {
  test.each(meters)('%s: lowest to highest of the whole part, in every row, for both hands together', (_name, meter) => {
    for (const piano of parts(meter))
      for (const [width, size] of [[40, 15], [300, 26], [393, 15], [760, 9], [HUGE, 12]] as const)
        for (const row of rowsOf(piano, width, size, 'all')) {
          expect(lanesOf(row)).toEqual(allLanes(piano));
          expect(row.headings).toEqual([]);
        }
  });

  test('"An empty part shows the octave from C4 to B4"', () => {
    const rows = rowsOf(pianoOf([[], []]), 393, 15, 'all');
    for (const row of rows) expect(row.lanes.map((l) => l.midi)).toEqual([71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60]);
  });

  test('a single pitch has a single line, and the whole keyboard has 88', () => {
    expect(rowsOf(pianoOf([[note('a', 0, 62)]]), 393, 15, 'all')[0]!.lanes.map((l) => l.midi)).toEqual([62]);
    const wide = pianoOf([[note('a', 0, 21, 480, 'L')], [note('b', 0, 108)]]);
    for (const row of rowsOf(wide, 40, 15, 'all')) expect(row.lanes).toHaveLength(88);
  });
});

/** Everything wrong with the blocks and beats of a row. */
function blockFaults(piano: PianoBlock, row: Row): string[] {
  const problems: string[] = [];
  const { beats: count, unit } = piano.timeSignature;
  const beatTicks = 1920 / unit;

  row.lanes.forEach((lane, i) => {
    if (lane.y < 0 || lane.y + row.lineHeight > row.height + EPSILON) problems.push(`line ${i} is outside the row`);
    if (i && lane.y < row.lanes[i - 1]!.y + row.lineHeight - EPSILON) problems.push(`line ${i} covers the one above`);
  });

  for (const bar of row.bars) {
    const measure = piano.measures.find((m) => m.id === bar.id)!;
    // "The beats are counted in the lower number of the time signature, so 6/8 counts to 6."
    if (bar.beats.map((b) => b.number).join() !== Array.from({ length: count }, (_, i) => i + 1).join())
      problems.push(`bar ${bar.number}: beats ${bar.beats.map((b) => b.number).join()}`);
    const step = bar.beats[1]!.x - bar.beats[0]!.x;
    if (!(step > 0)) problems.push(`bar ${bar.number}: the beats don't go to the right`);
    bar.beats.forEach((beat, i) => {
      if (!(beat.x >= bar.x && beat.x <= bar.x + bar.width)) problems.push(`bar ${bar.number}: beat ${beat.number} is outside`);
      if (Math.abs(beat.x - bar.beats[0]!.x - i * step) > EPSILON) problems.push(`bar ${bar.number}: uneven beats`);
    });

    // "Distance is time", so the start of the bar is the same point for every note.
    const perTick = step / beatTicks;
    let start: number | undefined;
    for (const key of new Set(keys(measure.notes))) {
      const stored = measure.notes.filter((n) => `${n.hand}${n.midi}` === key).sort((a, b) => a.tick - b.tick);
      const drawn = bar.notes.filter((n) => `${n.hand}${n.midi}` === key).sort((a, b) => a.x - b.x);
      if (stored.length !== drawn.length) {
        problems.push(`bar ${bar.number}: ${key} has ${drawn.length} blocks for ${stored.length} notes`);
        continue;
      }
      stored.forEach((n, i) => {
        const block = drawn[i]!;
        const what = `bar ${bar.number}: ${key} at ${n.tick}`;
        start ??= block.x - n.tick * perTick;
        if (Math.abs(block.x - n.tick * perTick - start) > EPSILON) problems.push(`${what} doesn't start at its time`);
        // A small gap may be left before the next block.
        if (block.width < n.durationTicks * perTick - row.size / 2) problems.push(`${what} is shorter than its note: ${block.width}`);
        if (block.width < row.size / 2) problems.push(`${what} is too narrow for a name: ${block.width}`);
        if (block.x < bar.x - EPSILON || block.x + block.width > bar.x + bar.width + EPSILON)
          problems.push(`${what} leaves its bar`);
        const lane = row.lanes.find((l) => l.midi === block.midi && (l.hand === null || l.hand === block.hand));
        if (!lane || Math.abs(lane.y - block.y) > EPSILON) problems.push(`${what} is not on its line`);
      });
    }
  }

  const blocks = row.bars.flatMap((b) => b.notes).sort((a, b) => a.y - b.y || a.x - b.x);
  blocks.forEach((block, i) => {
    const before = blocks[i - 1];
    if (before && before.y === block.y && block.x <= before.x + before.width + 1e-6)
      problems.push(`blocks of ${block.midi} touch at ${block.x}`);
  });
  return problems;
}

describe('blocks: "A block starts at the time of its note, is as long as the note"', () => {
  test.each(meters)('%s: placed by time, on their line, inside their bar, never touching', (_name, meter) => {
    const problems: string[] = [];
    for (const [p, piano] of parts(meter).entries())
      for (const pitches of bothPitches)
        for (const width of [300, 331, 393, 480, 600, 760, HUGE])
          for (const size of sizes)
            for (const row of rowsOf(piano, width, size, pitches))
              for (const problem of blockFaults(piano, row)) problems.push(`part ${p} ${pitches} ${width}/${size}: ${problem}`);
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('"A very short note is drawn wide enough for its name"', () => {
    const piano = pianoOf([[note('a', 0, 61, 1), note('b', 960, 62, 960)]]);
    for (const pitches of bothPitches)
      for (const size of sizes) {
        const [row] = rowsOf(piano, HUGE, size, pitches);
        const short = row!.bars[0]!.notes.find((n) => n.midi === 61)!;
        expect(short.width).toBeGreaterThanOrEqual(size / 2);
        expect(blockFaults(piano, row!)).toEqual([]);
      }
  });

  test('neighbouring 1/16 on one key, also across a bar line, don\'t touch', () => {
    const piano = pianoOf([
      [note('a', 1680, 60, 120), note('b', 1800, 60, 120)],
      [note('c', 0, 60, 120), note('d', 120, 60, 1800)],
    ]);
    for (const pitches of bothPitches)
      for (const size of sizes)
        for (const width of [300, 760, HUGE])
          for (const row of rowsOf(piano, width, size, pitches)) expect(blockFaults(piano, row)).toEqual([]);
  });
});

describe('rows: "Bars wrap and stretch as in a guitar tab"', () => {
  const allParts = meters.flatMap(([name, meter]): [string, PianoBlock][] => [
    ...[11, 12, 13].map((seed): [string, PianoBlock] => [`${name} seed ${seed}`, randomPiano(seed, meter)]),
    [`${name} full`, fullPiano(meter)],
  ]);

  test.each(bothPitches)('%s: no row is drawn wider than the width, and only a single bar is drawn smaller', (pitches) => {
    const problems: string[] = [];
    for (const [name, piano] of allParts)
      for (const width of widths)
        for (const size of sizes)
          rowsOf(piano, width, size, pitches).forEach((row, i) => {
            const at = `${name} ${width}/${size} row ${i}`;
            if (!(row.scale > 0 && row.scale <= 1)) problems.push(`${at}: scale ${row.scale}`);
            if (!(row.width * row.scale <= width + EPSILON)) problems.push(`${at}: drawn ${row.width * row.scale}`);
            if (drawnSmaller(row) && row.bars.length !== 1) problems.push(`${at}: ${row.bars.length} bars drawn smaller`);
            if (drawnSmaller(row) && row.width <= width) problems.push(`${at}: drawn smaller although it fits`);
            row.bars.forEach((bar, j) => {
              const before = row.bars[j - 1];
              if (bar.x < 0 || bar.x + bar.width > row.width + EPSILON) problems.push(`${at}: bar ${bar.id} outside the row`);
              if (before && bar.x < before.x + before.width - EPSILON) problems.push(`${at}: bar ${bar.id} overlaps`);
            });
          });
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test.each(bothPitches)('%s: every row but the last is stretched to the full width', (pitches) => {
    const problems: string[] = [];
    for (const [name, piano] of allParts)
      for (const width of widths)
        for (const size of sizes) {
          rowsOf(piano, width, size, pitches)
            .slice(0, -1)
            .forEach((row, i) => {
              if (!drawnSmaller(row) && Math.abs(row.width - width) > EPSILON)
                problems.push(`${name} ${width}/${size} row ${i}: ${row.width}`);
            });
        }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test.each(bothPitches)('%s: "A row holds as many bars as fit": the next bar would not have fitted', (pitches) => {
    const problems: string[] = [];
    for (const [name, meter] of meters)
      for (const seed of [21, 22, 23]) {
        const piano = randomPiano(seed, meter, { bars: 10 });
        for (const size of sizes) {
          const [whole, ...rest] = rowsOf(piano, HUGE, size, pitches);
          expect(rest).toEqual([]);
          const natural = whole!.bars;
          for (const width of widths) {
            let first = 0;
            for (const row of rowsOf(piano, width, size, pitches).slice(0, -1)) {
              const next = natural[first + row.bars.length]!;
              const end = row.bars[row.bars.length - 1]!;
              const margins = row.bars[0]!.x + (row.width - end.x - end.width);
              const needed = margins + next.x + next.width - natural[first]!.x;
              if (needed <= width - 0.5) problems.push(`${name} seed ${seed} ${width}/${size}: bar ${next.number} needs ${needed}`);
              first += row.bars.length;
            }
          }
        }
      }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  const eighths = (bar: number) =>
    Array.from({ length: 8 }, (_, i) => note(`${bar}-${i}`, i * 240, i % 2 ? 61 : 48, 240, i % 2 ? 'R' : 'L'));
  const alike = pianoOf(Array.from({ length: 13 }, (_, bar) => eighths(bar)));

  test.each(bothPitches)('%s: equal bars: equal counts, and the last row is stretched at most as much as the one above', (pitches) => {
    for (const size of sizes) {
      const natural = rowsOf(alike, HUGE, size, pitches)[0]!.bars[0]!.width;
      for (let width = 300; width <= 760; width += 10) {
        const rows = rowsOf(alike, width, size, pitches);
        const counts = rows.map((r) => r.bars.length);
        expect(counts.slice(0, -1)).toEqual(Array(counts.length - 1).fill(counts[0]));
        expect(counts[counts.length - 1]).toBeLessThanOrEqual(counts[0]!);
        const last = rows[rows.length - 1]!;
        const above = rows[rows.length - 2];
        if (!above || drawnSmaller(last)) continue;
        expect(last.bars[0]!.width).toBeGreaterThanOrEqual(natural - EPSILON);
        expect(last.bars[0]!.width).toBeLessThanOrEqual(Math.max(above.bars[0]!.width, natural) + EPSILON);
      }
    }
  });

  test.each(bothPitches)('%s: a wider page never needs more rows', (pitches) => {
    for (const size of sizes) {
      const piano = randomPiano(31, fourFour, { bars: 16 });
      const counts = Array.from({ length: 24 }, (_, i) => rowsOf(piano, 300 + i * 20, size, pitches).length);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
    }
  });

  test.each(bothPitches)('%s: one row isn\'t stretched, and two rows appear when one is too narrow', (pitches) => {
    const piano = pianoOf([eighths(0), eighths(1)]);
    for (const size of sizes) {
      const [natural] = rowsOf(piano, HUGE, size, pitches);
      expect(natural!.width).toBeLessThan(HUGE);
      for (const extra of [1, 50, 400]) {
        const rows = rowsOf(piano, natural!.width + extra, size, pitches);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.width).toBeCloseTo(natural!.width, 2);
        expect(rows[0]!.scale).toBeCloseTo(1, 9);
        expect(rows[0]!.bars.map((b) => b.width)).toEqual(natural!.bars.map((b) => b.width));
      }
      const narrow = rowsOf(piano, natural!.width - 5, size, pitches);
      expect(narrow.map((r) => r.bars.length)).toEqual([1, 1]);
      expect(narrow[0]!.width).toBeCloseTo(natural!.width - 5, 2);
    }
  });

  // 32 blocks of 1/16, each wide enough for "C#", can't fit in 300.
  const dense = Array.from({ length: 32 }, (_, i) => note(`d${i}`, i * 120, 61, 120));
  const eightFour: Meter = { beats: 8, unit: 4 };

  test.each(bothPitches)('%s: "A bar that is too wide on its own is drawn smaller"', (pitches) => {
    const rows = rowsOf(pianoOf([dense], eightFour), 300, 30, pitches);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.width).toBeGreaterThan(300);
    expect(rows[0]!.scale).toBeLessThan(1);
    expect(rows[0]!.width * rows[0]!.scale).toBeLessThanOrEqual(300 + EPSILON);
    expect(blockFaults(pianoOf([dense], eightFour), rows[0]!)).toEqual([]);
  });

  test.each(bothPitches)('%s: a short row after a bar that is too wide is not stretched', (pitches) => {
    const piano = pianoOf([dense, [note('a', 0, 61)]], eightFour);
    const [whole] = rowsOf(piano, HUGE, 30, pitches);
    const [wide, short] = whole!.bars;
    const width = whole!.width - wide!.width + 30; // room for the short bar and the names, not for the dense one
    expect(wide!.width).toBeGreaterThan(short!.width + 30);
    const rows = rowsOf(piano, width, 30, pitches);
    expect(rows.map((r) => r.bars.length)).toEqual([1, 1]);
    expect(rows[0]!.scale).toBeLessThan(1);
    expect(rows[1]!.scale).toBeCloseTo(1, 9);
    expect(rows[1]!.bars[0]!.width).toBeCloseTo(short!.width, 2);
  });
});

describe('maxHeight: "It is made smaller" when it is too high', () => {
  const tall = pianoOf([
    [note('low', 0, 21, 480, 'L'), note('high', 0, 108)],
    [note('a', 0, 60)],
    [note('b', 0, 64), note('c', 480, 67)],
  ]);

  test.each(bothPitches)('%s: height times scale stays within maxHeight, and width times scale within the width', (pitches) => {
    for (const piano of [tall, randomPiano(61, fourFour), fullPiano(fourFour)])
      for (const width of [40, 300, 393, 760])
        for (const size of [9, 15, 30])
          for (const maxHeight of [60, 200, 600, 900]) {
            const rows = rowsOf(piano, width, size, pitches, maxHeight);
            expect(rows.flatMap((r) => r.bars.map((b) => b.id))).toEqual(piano.measures.map((m) => m.id));
            for (const row of rows) {
              expect(row.scale).toBeGreaterThan(0);
              expect(row.scale).toBeLessThanOrEqual(1);
              expect(row.height * row.scale).toBeLessThanOrEqual(maxHeight + EPSILON);
              expect(row.width * row.scale).toBeLessThanOrEqual(width + EPSILON);
              // "below 1 when the row had to be made smaller"
              if (row.height <= maxHeight && row.width <= width) expect(row.scale).toBeCloseTo(1, 9);
            }
          }
  });

  test('a row of 88 lines is made smaller, and without maxHeight it is not', () => {
    const [free] = rowsOf(tall, HUGE, 15, 'all');
    expect(free!.scale).toBeCloseTo(1, 9);
    expect(free!.height).toBeGreaterThan(500);
    const [limited] = rowsOf(tall, HUGE, 15, 'all', 500);
    expect(limited!.scale).toBeLessThan(1);
    expect(limited!.height * limited!.scale).toBeLessThanOrEqual(500 + EPSILON);
    const [roomy] = rowsOf(tall, HUGE, 15, 'all', HUGE);
    expect(roomy!.scale).toBeCloseTo(1, 9);
  });
});

describe('isForTwoHands: "When both hands play"', () => {
  test.each([
    ['both in one bar', [[note('a', 0, 60), note('b', 0, 48, 480, 'L')]], true],
    ['both in different bars', [[note('a', 0, 60)], [], [note('b', 0, 48, 480, 'L')]], true],
    ['only the right hand', [[note('a', 0, 60), note('b', 0, 48)], [note('c', 0, 62)]], false],
    ['only the left hand', [[note('a', 0, 60, 480, 'L')]], false],
    ['nobody', [[], []], false],
  ] as [string, Note[][], boolean][])('%s', (_name, bars, expected) => {
    expect(isForTwoHands(pianoOf(bars))).toBe(expected);
  });
});

describe('drawPianoRow', () => {
  const colors = {
    right: '#a10001', onRight: '#a20002', left: '#a30003', onLeft: '#a40004',
    name: '#a50005', line: '#a60006', thin: '#a70007', shade: '#a80008',
  };
  const sharps: NameOf = (midi) => noteName(midi, 'sharp', 'english');
  const hungarianFlats: NameOf = (midi) => noteName(midi, 'flat', 'hungarian');

  type Element = { name: string; attributes: Record<string, string>; text: string; parent?: Element };

  function parse(svg: string) {
    const elements: Element[] = [];
    const problems: string[] = [];
    const open: Element[] = [];
    let roots = 0;
    const token = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)|(<)/g;
    for (const [, closing, name, attributes, alone, text, stray] of svg.matchAll(token)) {
      if (stray) problems.push('a broken tag');
      else if (text !== undefined) for (const element of open) element.text += text;
      else if (closing) {
        if (open.pop()?.name !== name) problems.push(`</${name}> doesn't match`);
      } else {
        const pairs = [...attributes!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)];
        if (new Set(pairs.map((p) => p[1])).size !== pairs.length) problems.push(`<${name}> repeats an attribute`);
        const element: Element = {
          name: name!,
          attributes: Object.fromEntries(pairs.map((p) => [p[1]!, p[2] ?? p[3]!])),
          text: '',
          parent: open[open.length - 1],
        };
        if (!open.length) roots++;
        elements.push(element);
        if (!alone) open.push(element);
      }
    }
    if (open.length) problems.push(`not closed: ${open.map((e) => e.name).join()}`);
    if (roots !== 1 || !svg.trim().startsWith('<svg')) problems.push('there is not one svg root');
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(svg)) problems.push('a bare &');
    if (/NaN|undefined|Infinity|null|\[object/.test(svg)) problems.push('a broken value');
    return { elements, problems };
  }

  /** A fill or stroke, also when it comes from a group around the element. */
  function paint(element: Element, key: 'fill' | 'stroke'): string | undefined {
    for (let at: Element | undefined = element; at; at = at.parent) {
      const styled = at.attributes.style?.match(new RegExp(`(?:^|;)\\s*${key}\\s*:\\s*([^;]+)`))?.[1]?.trim();
      const value = styled ?? at.attributes[key];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  const textsOf = (elements: Element[]) => elements.filter((e) => e.name === 'text').map((e) => e.text.trim());
  const shapesOf = (elements: Element[]) => elements.filter((e) => ['rect', 'path', 'polygon', 'circle', 'ellipse'].includes(e.name));

  const drawings = () =>
    [
      randomPiano(71, fourFour),
      randomPiano(72, { beats: 7, unit: 8 }),
      randomPiano(73, fourFour, { hands: 'L' }),
      randomPiano(74, fourFour, { hands: 'R' }),
      fullPiano({ beats: 6, unit: 8 }),
      pianoOf([[], []]),
    ].flatMap((piano) =>
      bothPitches.flatMap((pitches) =>
        ([[300, 30], [393, 15], [760, 9]] as const).flatMap(([width, size]) =>
          rowsOf(piano, width, size, pitches).map((row) => ({ row, pitches })),
        ),
      ),
    );

  test('well formed, without NaN or undefined, with the ratio of the row', () => {
    for (const { row } of drawings()) {
      const { svg, ratio } = drawPianoRow(row, sharps, colors);
      expect(parse(svg).problems).toEqual([]);
      expect(Math.abs(ratio / (row.width / row.height) - 1)).toBeLessThan(0.01);
    }
  });

  test.each([
    ['English with sharps', sharps],
    ['Hungarian with flats', hungarianFlats],
  ])('%s: every name once in each block, and once with its octave for each line', (_name, nameOf) => {
    for (const { row } of drawings()) {
      const { svg } = drawPianoRow(row, nameOf, colors);
      const inBlocks = row.bars.flatMap((b) => b.notes.map((n) => nameOf(n.midi).note));
      const atTheSide = row.lanes.flatMap((l) => (l.midi === null ? [] : [`${nameOf(l.midi).note}${nameOf(l.midi).octave}`]));
      const written = textsOf(parse(svg).elements).filter((text) => /^[A-H](#|b)?(-?\d+)?$/.test(text));
      expect(written.sort()).toEqual([...inBlocks, ...atTheSide].sort());
    }
  });

  test('the names are those that nameOf gives', () => {
    const [row] = rowsOf(pianoOf([[note('a', 0, 60), note('b', 480, 60), note('c', 0, 48, 960, 'L')]]), HUGE);
    const { svg } = drawPianoRow(row!, (midi) => ({ note: `k${midi}`, octave: 7 }), colors);
    const written = textsOf(parse(svg).elements).filter((text) => text.startsWith('k'));
    expect(written.sort()).toEqual(['k48', 'k487', 'k60', 'k60', 'k607']);
  });

  test('"Notes of the right hand are filled, and those of the left hand are outlined"', () => {
    for (const { row } of drawings()) {
      const shapes = shapesOf(parse(drawPianoRow(row, sharps, colors).svg).elements);
      const notes = row.bars.flatMap((b) => b.notes);
      expect(shapes.filter((s) => paint(s, 'fill') === colors.right)).toHaveLength(notes.filter((n) => n.hand === 'R').length);
      const outlined = shapes.filter((s) => paint(s, 'fill') === 'none' && paint(s, 'stroke') === colors.left);
      expect(outlined).toHaveLength(notes.filter((n) => n.hand === 'L').length);
      expect(shapes.filter((s) => paint(s, 'fill') === colors.left)).toEqual([]);
    }
  });

  test('"The lines of black keys are shaded": only those, and only with every half tone', () => {
    for (const { row, pitches } of drawings()) {
      const shaded = shapesOf(parse(drawPianoRow(row, sharps, colors).svg).elements).filter((s) => paint(s, 'fill') === colors.shade);
      if (pitches === 'used') {
        expect(shaded).toEqual([]);
        continue;
      }
      const black = row.lanes.filter((l) => l.midi !== null && isBlackKey(l.midi));
      const middles = shaded.map((s) => Number(s.attributes.y) + Number(s.attributes.height) / 2);
      const lineAt = (y: number) => row.lanes.find((l) => y > l.y && y < l.y + row.lineHeight);
      expect(new Set(middles.map((y) => lineAt(y)?.midi))).toEqual(new Set(black.map((l) => l.midi)));
    }
  });
});
