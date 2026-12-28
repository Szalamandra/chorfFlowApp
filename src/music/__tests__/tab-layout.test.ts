// Written from the "Guitar tabs" and "Timing" rules in PLAN.md, not from the code.
import type { TabBlock } from '@/song/schema';

import { drawTabRow, layoutTab } from '@/music/tab-layout';
import { notesBefore, tabMarks } from '@/music/tab-marks';
import { STANDARD, stringNames, tuningName, tuningNote, TUNINGS } from '@/music/tunings';

type Note = TabBlock['measures'][number]['notes'][number];
type Meter = TabBlock['timeSignature'];
type Row = ReturnType<typeof layoutTab>[number];

const standard = [64, 59, 55, 50, 45, 40];
const fourFour: Meter = { beats: 4, unit: 4 };
const meters: [string, Meter][] = [
  ['4/4', fourFour],
  ['3/4', { beats: 3, unit: 4 }],
  ['6/8', { beats: 6, unit: 8 }],
  ['7/8', { beats: 7, unit: 8 }],
  ['12/8', { beats: 12, unit: 8 }],
];
const widths = [300, 331, 360, 393, 412, 480, 540, 600, 680, 760];
const sizes = [9, 12, 15, 18, 22, 26, 30, 45, 60]; // up to a large practice text on a phone with a font twice as large
const HUGE = 10_000_000; // every bar fits, so there is one row, and one row isn't stretched
const EPSILON = 0.01;
/** Stretching may leave a scale a rounding error below 1. That isn't "drawn smaller". */
const drawnSmaller = (row: Row) => row.scale < 1 - 1e-9;

const note = (id: string, tick: number, string: number, fret: number, link?: Note['link'], durationTicks = 120): Note => ({
  id,
  tick,
  durationTicks,
  string,
  fret,
  ...(link ? { link } : {}),
});

const tabOf = (bars: Note[][], timeSignature: Meter = fourFour, tuning = standard): TabBlock => ({
  type: 'tab',
  id: 'tab',
  timeSignature,
  tuning: [...tuning],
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

/** Bars of very different density, with chords, 1/16 notes, two-digit frets and marks, stored in a random order. */
function randomTab(seed: number, meter: Meter, { bars = 7, links = true } = {}): TabBlock {
  const random = seeded(seed);
  const length = barLength(meter);
  let count = 0;
  return tabOf(
    Array.from({ length: bars }, () => {
      const density = [0, 0.04, 0.12, 0.3, 0.8][Math.floor(random() * 5)]!;
      const notes: Note[] = [];
      for (let string = 1; string <= 6; string++) {
        let tick = 0;
        while (tick < length) {
          if (random() >= density) {
            tick += 120;
            continue;
          }
          const duration = Math.min(length - tick, 120 * (1 + Math.floor(random() * 3)));
          const fret = random() < 0.5 ? 10 + Math.floor(random() * 15) : Math.floor(random() * 10);
          const link = links && random() < 0.4 ? (random() < 0.5 ? 'slur' : 'slide') : undefined;
          notes.push(note(`n${count++}`, tick, string, fret, link, duration));
          tick += duration;
        }
      }
      return notes.map((n) => [random(), n] as const).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    }),
    meter,
  );
}

/** Every 1/16 holds a two-digit fret with a mark, also the last and first place of a bar. */
function fullTab(meter: Meter): TabBlock {
  const places = barLength(meter) / 120;
  return tabOf(
    Array.from({ length: 3 }, (_, bar) =>
      Array.from({ length: places }, (__, i) =>
        note(`b${bar}-${i}`, i * 120, 1, (bar * places + i) % 2 ? 24 : 22, (i % 3 ? 'slur' : 'slide') as Note['link']),
      ),
    ),
    meter,
  );
}

/** The marks of a tab, worked out from the rule: same string, the note before, a different fret. */
function expectedMarks(tab: TabBlock) {
  const last = new Map<number, Note>();
  const marks: { id: string; string: number; mark: string; previous: Note }[] = [];
  for (const measure of tab.measures)
    for (const n of [...measure.notes].sort((a, b) => a.tick - b.tick)) {
      const previous = last.get(n.string);
      last.set(n.string, n);
      if (!n.link || !previous || previous.fret === n.fret) continue;
      const up = n.fret > previous.fret;
      const mark = n.link === 'slur' ? (up ? 'h' : 'p') : up ? '/' : '\\';
      marks.push({ id: n.id, string: n.string, mark, previous });
    }
  return marks;
}

/** Where each note of the tab is drawn: its row and x. Notes of one string stand in time order. */
function placesOf(tab: TabBlock, rows: Row[]) {
  const places = new Map<string, { row: number; x: number }>();
  const bars = rows.flatMap((row, index) => row.bars.map((bar) => ({ bar, row: index })));
  tab.measures.forEach((measure, i) => {
    const { bar, row } = bars[i]!;
    for (let string = 1; string <= tab.tuning.length; string++) {
      const drawn = bar.notes.filter((n) => n.string === string).sort((a, b) => a.x - b.x);
      const stored = measure.notes.filter((n) => n.string === string).sort((a, b) => a.tick - b.tick);
      stored.forEach((n, j) => places.set(n.id, { row, x: drawn[j]!.x }));
    }
  });
  return places;
}

const stringAndFret = (notes: { string: number; fret: number }[]) => notes.map((n) => `${n.string}:${n.fret}`).sort();

/** Numbers, marks and bar lines that touch each other on a string. A digit or mark is 0.6 * size wide. */
function touching(row: Row): string[] {
  const problems: string[] = [];
  const lines: number[] = [];
  for (const x of row.bars.flatMap((b) => [b.x, b.x + b.width]).sort((a, b) => a - b))
    if (!lines.length || x - lines[lines.length - 1]! > EPSILON) lines.push(x);
  const wide = 0.6 * row.size;
  for (let string = 1; string <= row.strings; string++) {
    const items = row.bars
      .flatMap((bar) => [
        ...bar.notes.filter((n) => n.string === string).map((n) => ({ what: `${n.fret}`, x: n.x, w: wide * `${n.fret}`.length })),
        ...bar.marks.filter((m) => m.string === string).map((m) => ({ what: `${m.mark}`, x: m.x, w: wide })),
      ])
      .map((item) => ({ what: item.what, left: item.x - item.w / 2, right: item.x + item.w / 2 }))
      .sort((a, b) => a.left - b.left);
    items.forEach((item, i) => {
      const before = items[i - 1];
      if (before && item.left <= before.right + 1e-6)
        problems.push(`string ${string}: ${before.what} touches ${item.what} (${before.right} / ${item.left})`);
      for (const line of lines)
        if (line >= item.left - 1e-6 && line <= item.right + 1e-6)
          problems.push(`string ${string}: ${item.what} touches the bar line at ${line}`);
      if (item.left < 0 || item.right > row.width) problems.push(`string ${string}: ${item.what} is outside the row`);
    });
  }
  return problems;
}

describe('marks: "A mark joins a note to the one before it on the same string of the same tab"', () => {
  const marksOf = (...bars: Note[][]) => Object.fromEntries(tabMarks(tabOf(bars)));

  test.each([
    ['slur', 5, 7, 'h'],
    ['slur', 7, 5, 'p'],
    ['slide', 5, 7, '/'],
    ['slide', 7, 5, '\\'],
    ['slur', 0, 1, 'h'],
    ['slur', 1, 0, 'p'],
    ['slur', 9, 10, 'h'],
    ['slide', 10, 9, '\\'],
    ['slide', 0, 24, '/'],
  ] as const)('%s from fret %i to %i is shown as %s', (link, from, to, mark) => {
    expect(marksOf([note('a', 0, 1, from), note('b', 480, 1, to, link)])).toEqual({ b: mark });
  });

  test('a mark without a note before it is not shown', () => {
    expect(marksOf([note('a', 0, 1, 5, 'slur'), note('b', 0, 2, 7, 'slide')])).toEqual({});
  });

  test('a mark with the same fret as the note before is not shown', () => {
    expect(marksOf([note('a', 0, 1, 5), note('b', 480, 1, 5, 'slur'), note('c', 960, 1, 5, 'slide')])).toEqual({});
  });

  test('a note without a link has no mark', () => {
    expect(marksOf([note('a', 0, 1, 5), note('b', 480, 1, 7)])).toEqual({});
  });

  test('only the same string counts', () => {
    expect(marksOf([note('a', 0, 2, 3), note('b', 480, 1, 7, 'slur')])).toEqual({});
    expect(marksOf([note('a', 0, 1, 9), note('other', 240, 2, 3), note('b', 480, 1, 7, 'slur')])).toEqual({ b: 'p' });
  });

  test('the nearest note before counts, not an earlier one', () => {
    expect(marksOf([note('a', 0, 1, 3), note('b', 240, 1, 9), note('c', 480, 1, 7, 'slur')])).toEqual({ c: 'p' });
    expect(marksOf([note('a', 0, 1, 3), note('b', 240, 1, 7), note('c', 480, 1, 7, 'slur')])).toEqual({});
  });

  test('a chain of marks', () => {
    expect(marksOf([note('a', 0, 1, 5), note('b', 120, 1, 7, 'slur'), note('c', 240, 1, 5, 'slur')])).toEqual({ b: 'h', c: 'p' });
  });

  test('"also across a bar line", and over an empty bar', () => {
    expect(marksOf([note('a', 1800, 3, 2)], [note('b', 0, 3, 4, 'slide')])).toEqual({ b: '/' });
    expect(marksOf([note('a', 0, 3, 4)], [], [note('b', 960, 3, 2, 'slur')])).toEqual({ b: 'p' });
  });

  test('notes may be stored in any order in a bar', () => {
    expect(
      marksOf(
        [note('late', 960, 1, 8), note('early', 0, 1, 2)],
        [note('second', 480, 1, 3, 'slur'), note('first', 0, 1, 5, 'slur')],
      ),
    ).toEqual({ first: 'p', second: 'p' });
    expect(marksOf([note('b', 480, 1, 7, 'slur'), note('a', 0, 1, 5)])).toEqual({ b: 'h' });
  });

  test('an empty tab has no marks, and the tab is not changed (the link stays stored)', () => {
    expect(tabMarks({ measures: [] }).size).toBe(0);
    const tab = tabOf([[note('b', 480, 1, 5, 'slur'), note('a', 0, 1, 5)]]);
    const copy = structuredClone(tab);
    tabMarks(tab);
    notesBefore(tab);
    expect(tab).toEqual(copy);
  });

  test('notesBefore gives the note before on the same string, also across bars', () => {
    const before = notesBefore(
      tabOf([
        [note('c', 960, 1, 5), note('a', 0, 1, 3), note('x', 480, 2, 1)],
        [],
        [note('d', 0, 1, 5), note('y', 0, 2, 1), note('z', 0, 6, 0)],
      ]),
    );
    expect(Object.fromEntries([...before].map(([id, n]) => [id, n.id]))).toEqual({ c: 'a', d: 'c', y: 'x' });
  });
});

describe('tunings: "Standard, Drop D, half a tone lower, Open G and DADGAD"', () => {
  const listed = [
    // name, MIDI from string 1 to 6, notes from low to high
    ['Standard', [64, 59, 55, 50, 45, 40], 'E A D G B E'],
    ['Drop D', [64, 59, 55, 50, 45, 38], 'D A D G B E'],
    ['Half a tone lower', [63, 58, 54, 49, 44, 39], 'Eb Ab Db Gb Bb Eb'],
    ['Open G', [62, 59, 55, 50, 43, 38], 'D G D G B D'],
    ['DADGAD', [62, 57, 55, 50, 45, 38], 'D A D G A D'],
  ] as const;
  const hungarian = (notes: string) => notes.split(' ').map((n) => (n === 'B' ? 'H' : n === 'Bb' ? 'B' : n)).join(' ');

  test('the list has these five, and STANDARD is the standard one', () => {
    expect(TUNINGS.map((t) => t.name).sort()).toEqual(listed.map(([name]) => name).sort());
    expect(STANDARD).toEqual(standard);
  });

  test.each(listed)('%s: pitches, name, notes and string names', (name, pitches, notes) => {
    expect(TUNINGS.find((t) => t.name === name)?.strings).toEqual(pitches);
    for (const naming of ['english', 'hungarian'] as const) {
      const expected = naming === 'english' ? notes : hungarian(notes);
      expect(tuningName(pitches, naming)).toBe(name);
      expect(tuningNote(pitches, naming)).toBe(name === 'Standard' ? null : `Tuning: ${name}, ${expected}`);
      const highestFirst = expected.split(' ').reverse();
      const names = stringNames(pitches, naming);
      // The case of string 1 is only fixed for the standard tuning.
      expect(names[0]?.toLowerCase()).toBe(highestFirst[0]?.toLowerCase());
      expect(names.slice(1)).toEqual(highestFirst.slice(1));
    }
  });

  test('"The highest string of the standard tuning is a small e", and B is H in Hungarian', () => {
    expect(stringNames(standard, 'english')).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(stringNames(standard, 'hungarian')).toEqual(['e', 'H', 'G', 'D', 'A', 'E']);
  });

  test('all twelve notes, with flats', () => {
    const pitches = [71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60];
    const english = ['B', 'Bb', 'A', 'Ab', 'G', 'Gb', 'F', 'E', 'Eb', 'D', 'Db', 'C'];
    const german = ['H', 'B', ...english.slice(2)];
    for (const [naming, expected] of [['english', english], ['hungarian', german]] as const) {
      const names = stringNames(pitches, naming);
      expect(names[0]?.toLowerCase()).toBe(expected[0]?.toLowerCase());
      expect(names.slice(1)).toEqual(expected.slice(1));
    }
  });

  test('another tuning is named by its notes from low to high', () => {
    expect(tuningName([64, 59, 55, 50, 45, 36], 'english')).toBe('C A D G B E');
    expect(tuningName([64, 59, 55, 50, 45, 36], 'hungarian')).toBe('C A D G H E');
    expect(tuningName([63, 58, 54, 49, 44, 37], 'english')).toBe('Db Ab Db Gb Bb Eb');
    expect(tuningName([63, 58, 54, 49, 44, 37], 'hungarian')).toBe('Db Ab Db Gb B Eb');
    expect(tuningName([43, 38, 33, 28], 'english')).toBe('E A D G');
    expect(tuningNote([64, 59, 55, 50, 45, 36], 'english')).toContain('C A D G B E');
    expect(tuningNote([64, 59, 55, 50, 45, 36], 'hungarian')).toContain('C A D G H E');
  });
});

describe('rows: every bar once, in order', () => {
  test.each(meters)('%s: ids, numbers, notes and marks', (_name, meter) => {
    for (const seed of [1, 2, 3]) {
      const tab = randomTab(seed, meter, { bars: 12 });
      const copy = structuredClone(tab);
      for (const [width, size] of [[300, 30], [393, 15], [760, 9]] as const) {
        const rows = layoutTab(tab, width, size);
        const bars = rows.flatMap((r) => r.bars);
        expect(bars.map((b) => b.id)).toEqual(tab.measures.map((m) => m.id));
        expect(bars.map((b) => b.number)).toEqual(tab.measures.map((_, i) => i + 1));
        for (const row of rows) {
          expect(row.id).toBe(row.bars[0]?.id);
          expect(row.size).toBe(size);
          expect(row.strings).toBe(6);
          expect(row.height).toBeGreaterThan(0);
        }
        bars.forEach((bar, i) => expect(stringAndFret(bar.notes)).toEqual(stringAndFret(tab.measures[i]!.notes)));
        expect(rows.flatMap((r) => r.bars.flatMap((b) => b.marks.map((m) => `${m.string}${m.mark}`))).sort()).toEqual(
          expectedMarks(tab)
            .map((m) => `${m.string}${m.mark}`)
            .sort(),
        );
      }
      expect(tab).toEqual(copy);
    }
  });

  test('a mark stands between its two notes, also across a bar line', () => {
    const problems: string[] = [];
    for (const [name, meter] of meters)
      for (const tab of [randomTab(4, meter), randomTab(5, meter), fullTab(meter)])
        for (const [width, size] of [[300, 26], [412, 15], [760, 9], [HUGE, 18]] as const) {
          const rows = layoutTab(tab, width, size);
          const places = placesOf(tab, rows);
          for (const mark of expectedMarks(tab)) {
            const here = places.get(mark.id)!;
            const there = places.get(mark.previous.id)!;
            if (here.row !== there.row) continue;
            const found = rows[here.row]!.bars.flatMap((b) => b.marks).some(
              (m) => m.string === mark.string && m.mark === mark.mark && m.x > there.x && m.x < here.x,
            );
            if (!found) problems.push(`${name} ${width}/${size}: no ${mark.mark} between ${mark.previous.id} and ${mark.id}`);
          }
        }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('"Another tuning never changes the fret numbers", and a row has as many strings as the tuning', () => {
    const tab = randomTab(6, fourFour);
    const frets = (t: TabBlock) => layoutTab(t, 500, 14).flatMap((r) => r.bars.map((b) => stringAndFret(b.notes)));
    expect(frets({ ...tab, tuning: [64, 59, 55, 50, 45, 38] })).toEqual(frets(tab));
    const bass = tabOf([[note('a', 0, 4, 3)]], fourFour, [43, 38, 33, 28]);
    expect(layoutTab(bass, 400, 14).map((r) => r.strings)).toEqual([4]);
  });
});

describe('rows: fitting and stretching', () => {
  const allTabs = meters.flatMap(([name, meter]): [string, TabBlock][] => [
    ...[11, 12, 13, 14].map((seed): [string, TabBlock] => [`${name} seed ${seed}`, randomTab(seed, meter)]),
    [`${name} full`, fullTab(meter)],
  ]);

  test('no row is drawn wider than the width, and only a single bar is drawn smaller', () => {
    const problems: string[] = [];
    for (const [name, tab] of allTabs)
      for (const width of widths)
        for (const size of sizes)
          layoutTab(tab, width, size).forEach((row, i) => {
            const at = `${name} ${width}/${size} row ${i}`;
            if (!(row.scale > 0 && row.scale <= 1)) problems.push(`${at}: scale ${row.scale}`);
            if (!(row.width * row.scale <= width + EPSILON)) problems.push(`${at}: drawn ${row.width * row.scale}`);
            if (drawnSmaller(row) && row.bars.length !== 1) problems.push(`${at}: ${row.bars.length} bars drawn smaller`);
            if (drawnSmaller(row) && row.width <= width) problems.push(`${at}: drawn smaller although it fits`);
            row.bars.forEach((bar, j) => {
              const before = row.bars[j - 1];
              if (bar.x < 0 || bar.x + bar.width > row.width + EPSILON) problems.push(`${at}: bar ${bar.id} outside the row`);
              if (before && bar.x < before.x + before.width - EPSILON) problems.push(`${at}: bar ${bar.id} overlaps`);
              for (const n of bar.notes)
                if (!(n.x > bar.x && n.x < bar.x + bar.width)) problems.push(`${at}: a note is outside bar ${bar.id}`);
            });
          });
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('every row but the last is stretched to the full width', () => {
    const problems: string[] = [];
    for (const [name, tab] of allTabs)
      for (const width of widths)
        for (const size of sizes) {
          const rows = layoutTab(tab, width, size);
          rows.slice(0, -1).forEach((row, i) => {
            if (!drawnSmaller(row) && Math.abs(row.width - width) > EPSILON)
              problems.push(`${name} ${width}/${size} row ${i}: ${row.width}`);
          });
        }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('"A row holds as many bars as fit": the next bar would not have fitted', () => {
    const problems: string[] = [];
    for (const [name, meter] of meters)
      for (const seed of [21, 22, 23]) {
        const tab = randomTab(seed, meter, { bars: 10, links: false });
        for (const size of sizes) {
          const [whole, ...rest] = layoutTab(tab, HUGE, size);
          expect(rest).toEqual([]);
          const natural = whole!.bars;
          const end = natural[natural.length - 1]!;
          const margins = natural[0]!.x + (whole!.width - end.x - end.width);
          for (const width of widths) {
            let first = 0;
            for (const row of layoutTab(tab, width, size).slice(0, -1)) {
              const next = natural[first + row.bars.length]!;
              const needed = margins + next.x + next.width - natural[first]!.x;
              if (needed <= width - 0.5) problems.push(`${name} seed ${seed} ${width}/${size}: bar ${next.number} needs ${needed}`);
              first += row.bars.length;
            }
          }
        }
      }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  const eighths = (bar: number) => Array.from({ length: 8 }, (_, i) => note(`${bar}-${i}`, i * 240, 1, i % 2 ? 12 : 3));
  const alike = tabOf(Array.from({ length: 13 }, (_, bar) => eighths(bar)));

  test('equal bars: equal counts in the full rows, and the last row is stretched at most as much as the one above', () => {
    for (const size of sizes) {
      const natural = layoutTab(alike, HUGE, size)[0]!.bars[0]!.width;
      for (let width = 300; width <= 760; width += 10) {
        const rows = layoutTab(alike, width, size);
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

  test('a wider page never needs more rows', () => {
    for (const size of sizes) {
      const tab = randomTab(31, fourFour, { bars: 16, links: false });
      const counts = Array.from({ length: 47 }, (_, i) => layoutTab(tab, 300 + i * 10, size).length);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
    }
  });

  test('"A tab with one row isn\'t stretched", and two rows appear when one is too narrow', () => {
    const tab = tabOf([eighths(0), eighths(1)]);
    for (const size of sizes) {
      const [natural] = layoutTab(tab, HUGE, size);
      expect(natural!.width).toBeLessThan(HUGE);
      for (const extra of [1, 50, 400]) {
        const rows = layoutTab(tab, natural!.width + extra, size);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.width).toBeCloseTo(natural!.width, 2);
        expect(rows[0]!.scale).toBeCloseTo(1, 9);
        expect(rows[0]!.bars.map((b) => b.width)).toEqual(natural!.bars.map((b) => b.width));
      }
      const narrow = layoutTab(tab, natural!.width - 5, size);
      expect(narrow.map((r) => r.bars.length)).toEqual([1, 1]);
      expect(narrow[0]!.width).toBeCloseTo(natural!.width - 5, 2);
    }
  });

  const dense = (bar: number) =>
    Array.from({ length: 16 }, (_, i) =>
      [1, 2, 3, 4, 5, 6].map((string) => note(`d${bar}-${i}-${string}`, i * 120, string, 24)),
    ).flat();

  test('"A bar that is too wide on its own is drawn smaller"', () => {
    // 16 two-digit numbers of 36 each can't fit in 300.
    const rows = layoutTab(tabOf([dense(0)]), 300, 30);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.width).toBeGreaterThan(16 * 36);
    expect(rows[0]!.scale).toBeLessThan(1);
    expect(rows[0]!.width * rows[0]!.scale).toBeLessThanOrEqual(300 + EPSILON);
    expect(touching(rows[0]!)).toEqual([]);
  });

  test('a short row after a bar that is too wide is not stretched', () => {
    const tab = tabOf([dense(0), [note('a', 0, 1, 3)]]);
    const natural = layoutTab(tab, HUGE, 30)[0]!.bars[1]!.width;
    const rows = layoutTab(tab, 760, 30);
    expect(rows.map((r) => r.bars.length)).toEqual([1, 1]);
    expect(rows[0]!.scale).toBeLessThan(1);
    expect(rows[1]!.scale).toBeCloseTo(1, 9);
    expect(rows[1]!.bars[0]!.width).toBeCloseTo(natural, 2);
  });
});

describe('inside a bar: "distance is time"', () => {
  test.each(meters)('%s: notes and beats are placed by their time', (_name, meter) => {
    const problems: string[] = [];
    const beatTicks = 1920 / meter.unit;
    const simple = meter.unit === 4;
    for (const tab of [randomTab(41, meter), randomTab(42, meter), randomTab(43, meter), fullTab(meter)])
      for (const [width, size] of [[300, 30], [360, 18], [412, 9], [760, 15], [HUGE, 12]] as const) {
        const rows = layoutTab(tab, width, size);
        const places = placesOf(tab, rows);
        rows
          .flatMap((r) => r.bars)
          .forEach((bar, i) => {
            const at = `${width}/${size} bar ${i + 1}`;
            const beats = bar.beats;
            expect(beats.map((b) => b.number)).toEqual(beats.map((_, j) => j + 1));
            expect(beats.length).toBeGreaterThan(0);
            if (simple) expect(beats).toHaveLength(meter.beats);
            const step = beats.length > 1 ? beats[1]!.x - beats[0]!.x : 0;
            beats.forEach((beat, j) => {
              if (!(beat.x > bar.x && beat.x < bar.x + bar.width)) problems.push(`${at}: beat ${beat.number} outside the bar`);
              if (j && !(step > 0 && Math.abs(beat.x - beats[0]!.x - j * step) <= EPSILON))
                problems.push(`${at}: beats are not evenly spaced`);
            });

            const notes = tab.measures[i]!.notes.map((n) => ({ tick: n.tick, x: places.get(n.id)!.x })).sort(
              (a, b) => a.tick - b.tick,
            );
            const first = notes[0];
            const last = notes[notes.length - 1];
            // In x/4 the beats give the scale. Elsewhere only the notes do, as the beat count isn't fixed.
            let origin: { tick: number; x: number; perTick: number } | undefined;
            if (simple) origin = { tick: 0, x: beats[0]!.x, perTick: step / beatTicks };
            else if (first && last && last.tick > first.tick)
              origin = { tick: first.tick, x: first.x, perTick: (last.x - first.x) / (last.tick - first.tick) };
            if (!origin) return;
            if (!(origin.perTick > 0)) problems.push(`${at}: time doesn't go right`);
            for (const n of notes)
              if (Math.abs(n.x - origin.x - (n.tick - origin.tick) * origin.perTick) > EPSILON)
                problems.push(`${at}: the note at tick ${n.tick} is at ${n.x}`);
          });
      }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('an empty bar still has its four beats, one row and no notes', () => {
    const rows = layoutTab(tabOf([[]]), 393, 15);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.bars[0]!.beats.map((b) => b.number)).toEqual([1, 2, 3, 4]);
    expect(rows[0]!.bars[0]!.notes).toEqual([]);
    expect(rows[0]!.bars[0]!.marks).toEqual([]);
  });
});

describe('"Numbers and marks never touch each other"', () => {
  test.each(meters)('%s: random and full bars', (_name, meter) => {
    const problems: string[] = [];
    const tabs = [...[51, 52, 53, 54, 55, 56].map((seed) => randomTab(seed, meter)), fullTab(meter)];
    tabs.forEach((tab, t) => {
      for (const width of [...widths, HUGE])
        for (const size of sizes)
          for (const row of layoutTab(tab, width, size))
            for (const problem of touching(row)) problems.push(`tab ${t} ${width}/${size}: ${problem}`);
    });
    expect(problems.slice(0, 8)).toEqual([]);
  });

  test('a mark right after a bar line, between two-digit frets on neighbouring 1/16', () => {
    for (const link of ['slur', 'slide'] as const) {
      const tab = tabOf([[note('a', 1800, 1, 24)], [note('b', 0, 1, 22, link), note('c', 120, 1, 24, link)]]);
      for (const size of sizes)
        for (const width of [300, 760, HUGE]) {
          const rows = layoutTab(tab, width, size);
          expect(rows.flatMap((r) => r.bars.flatMap((b) => b.marks))).toHaveLength(2);
          expect(rows.flatMap(touching)).toEqual([]);
        }
    }
  });
});

describe('drawTabRow', () => {
  const colors = { number: '#111111', string: '#222222', name: '#333333', mark: '#444444' };
  const textsOf = (svg: string) => [...svg.matchAll(/>([^<]+)</g)].map((m) => m[1]!.trim());

  function faults(svg: string): string[] {
    const problems: string[] = [];
    const open: string[] = [];
    let roots = 0;
    const rest = svg.replace(
      /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g,
      (_all, closing: string, name: string, attributes: string, alone: string) => {
        const keys = [...attributes.matchAll(/([\w:.-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g)].map((m) => m[1]);
        if (new Set(keys).size !== keys.length) problems.push(`<${name}> repeats an attribute`);
        if (closing) {
          if (open.pop() !== name) problems.push(`</${name}> doesn't match`);
        } else {
          if (!open.length) roots++;
          if (!alone) open.push(name);
        }
        return '';
      },
    );
    if (open.length) problems.push(`not closed: ${open.join()}`);
    if (roots !== 1 || !svg.trim().startsWith('<svg')) problems.push('there is not one svg root');
    if (rest.includes('<')) problems.push('a broken tag');
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(svg)) problems.push('a bare &');
    if (/NaN|undefined|Infinity|null|\[object/.test(svg)) problems.push('a broken value');
    return problems;
  }

  /** Each wanted text that the drawing has fewer of than wanted. */
  function missing(svg: string, wanted: string[]): string[] {
    const texts = textsOf(svg);
    return wanted.filter((text) => {
      const at = texts.indexOf(text);
      if (at >= 0) texts.splice(at, 1);
      return at < 0;
    });
  }

  test('every string name, fret number and mark is in the drawing', () => {
    const tab = tabOf([
      [note('a', 0, 1, 13), note('b', 240, 1, 17, 'slur'), note('c', 480, 1, 15, 'slur'), note('d', 720, 1, 19, 'slide')],
      [note('e', 0, 1, 16, 'slide'), note('f', 0, 2, 0), note('g', 0, 6, 24), note('h', 960, 3, 21)],
    ]);
    const names = stringNames(standard, 'english');
    const [row] = layoutTab(tab, 760, 15);
    const { svg, ratio } = drawTabRow(row!, names, colors);
    expect(faults(svg)).toEqual([]);
    expect(missing(svg, [...names, '13', '17', '15', '19', '16', '0', '24', '21', 'h', 'p', '/', '\\'])).toEqual([]);
    expect(ratio).toBeCloseTo(row!.width / row!.height, 2); // the drawing rounds its sizes
  });

  test.each(meters)('%s: well formed, without NaN or undefined, for every row', (_name, meter) => {
    for (const tab of [randomTab(61, meter), fullTab(meter), tabOf([[]], meter)])
      for (const [width, size] of [[300, 30], [393, 15], [760, 9]] as const)
        for (const row of layoutTab(tab, width, size)) {
          const names = stringNames(standard, 'hungarian');
          const { svg, ratio } = drawTabRow(row, names, colors);
          expect(faults(svg)).toEqual([]);
          const frets = row.bars.flatMap((b) => b.notes.map((n) => `${n.fret}`));
          expect(missing(svg, [...names, ...frets])).toEqual([]);
          expect(ratio).toBeCloseTo(row.width / row.height, 2);
        }
  });

  test('other string names, such as flats and a four-string tuning', () => {
    for (const tuning of [[63, 58, 54, 49, 44, 39], [43, 38, 33, 28]]) {
      const tab = tabOf([[note('a', 0, 1, 14)]], fourFour, tuning);
      const names = stringNames(tuning, 'english');
      const [row] = layoutTab(tab, 393, 15);
      const { svg } = drawTabRow(row!, names, colors);
      expect(faults(svg)).toEqual([]);
      expect(missing(svg, [...names, '14'])).toEqual([]);
    }
  });
});
