// Written from the "Chord charts: showing them" and "Timing" rules in PLAN.md, not from the code.
// Assumed: the x of a chord is counted from the left of its row, like the x of a bar.
import { drawChartRow, layoutChart } from '@/music/chart-layout';

type Chart = Parameters<typeof layoutChart>[0];
type Meter = Chart['timeSignature'];
type Row = ReturnType<typeof layoutChart>[number];
type Bar = Row['bars'][number];

const fourFour: Meter = { beats: 4, unit: 4 };
const meters: [string, Meter][] = [
  ['4/4', fourFour],
  ['3/4', { beats: 3, unit: 4 }],
  ['6/8', { beats: 6, unit: 8 }],
  ['7/8', { beats: 7, unit: 8 }],
  ['12/8', { beats: 12, unit: 8 }],
];
const widths = [300, 331, 360, 393, 412, 480, 540, 600, 680, 760];
const sizes = [9, 12, 15, 18, 22, 26, 30, 45, 60];
const EPSILON = 0.01;
const colors = { chord: '#aa0000', line: '#00bb00', mark: '#0000cc' };

const short = ['C', 'G', 'Am', 'F', 'H7'];
const NAMES = [...short, 'F#m7b5/C#', 'Hm7b5/F#', 'Bbmaj7', 'N.C.', 'x2', '|', 'Csus4', 'play softly'];

type Mark = [tick: number, name: string];
const chartOf = (bars: Mark[][], timeSignature = fourFour): Chart => ({
  id: 'chart',
  timeSignature,
  measures: bars.map((marks, m) => ({
    id: `bar${m}`,
    chords: marks.map(([tick, name], c) => ({ id: `bar${m}-c${c}`, tick, name })),
  })),
});

const length = ({ beats, unit }: Meter) => (beats * 1920) / unit;
const beat = ({ unit }: Meter) => 1920 / unit;
/** The places of a bar: the beats, and halfway between them unless the lower number is 8 or 16. */
const placesOf = (meter: Meter) => {
  const step = meter.unit >= 8 ? beat(meter) : beat(meter) / 2;
  return Array.from({ length: length(meter) / step }, (_, i) => i * step);
};
const nameOfBeat = (tick: number, meter: Meter) => {
  const count = tick / beat(meter);
  return `${Math.floor(count) + 1}${count % 1 ? '½' : ''}`;
};

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bars of very different density. The chords are stored in time order here: the order of storage has its own test. */
function randomChart(seed: number, meter: Meter): Chart {
  const random = seeded(seed);
  const names = seed % 3 === 0 ? short : NAMES;
  const density = [[0.1, 0.2], [0, 0.15, 0.4], [0, 0.2, 0.5, 1]][seed % 3]!;
  return chartOf(
    Array.from({ length: 5 + Math.floor(random() * 6) }, () => {
      const chance = density[Math.floor(random() * density.length)]!;
      return placesOf(meter)
        .filter(() => random() < chance)
        .map((tick): Mark => [tick, names[Math.floor(random() * names.length)]!]);
    }),
    meter,
  );
}

const allBars = (rows: Row[]) => rows.flatMap((r) => r.bars);
const byX = (bar: Bar) => [...bar.chords].sort((a, b) => a.x - b.x);
/** How many bars a row has room for, also when the chart has fewer. */
const perRow = (rows: Row[]) => rows[0]!.bars.length;

/** Everything that is wrong with a layout, by the rules. */
function faults(chart: Chart, rows: Row[], width: number, size: number): string[] {
  const found: string[] = [];
  const bars = allBars(rows);
  if (bars.map((b) => b.id).join() !== chart.measures.map((m) => m.id).join()) return ['bars missing, doubled or out of order'];
  if (bars.map((b) => b.number).join() !== chart.measures.map((_, i) => i + 1).join()) found.push('bar numbers');
  const k = perRow(rows);
  if (![1, 2, 4].includes(k)) found.push(`${k} bars in a row`);
  rows.forEach((row, i) => {
    if (i < rows.length - 1 ? row.bars.length !== k : row.bars.length > k || !row.bars.length) found.push(`row ${i} has ${row.bars.length}`);
    if (!(row.width <= width + EPSILON && row.width > 0 && row.height > 0)) found.push(`row ${i} is ${row.width} x ${row.height}`);
    if (row.size !== rows[0]!.size) found.push('text sizes differ');
    if (!(row.size > 0 && row.size <= size + EPSILON)) found.push(`text size ${row.size}`);
    if (row.time !== (i === 0 ? `${chart.timeSignature.beats}/${chart.timeSignature.unit}` : null)) found.push(`time of row ${i}: ${row.time}`);
    row.bars.forEach((bar, b) => {
      if (Math.abs(bar.width - bars[0]!.width) > EPSILON) found.push(`bar ${bar.number} is ${bar.width} wide, not ${bars[0]!.width}`);
      if (bar.x < -EPSILON || bar.x + bar.width > row.width + EPSILON) found.push(`bar ${bar.number} leaves its row`);
      if (b > 0 && bar.x < row.bars[b - 1]!.x + row.bars[b - 1]!.width - EPSILON) found.push(`bar ${bar.number} overlaps`);
    });
  });
  if (rows[0]!.size < size - EPSILON && k !== 1) found.push(`text got smaller with ${k} bars in a row`);

  chart.measures.forEach((measure, m) => {
    const bar = bars[m]!;
    const stored = [...measure.chords].sort((a, b) => a.tick - b.tick);
    const shown = byX(bar);
    if (shown.map((c) => `${c.id} ${c.name}`).join() !== stored.map((c) => `${c.id} ${c.name}`).join()) {
      found.push(`bar ${bar.number}: chords or their order`);
      return;
    }
    const between = stored.some((c) => c.tick % beat(chart.timeSignature) !== 0);
    shown.forEach((c, i) => {
      const at = `bar ${bar.number} "${c.name}"`;
      if (![c.x, c.width].every(Number.isFinite) || c.width < 0.2 * rows[0]!.size * c.name.length) found.push(`${at}: width ${c.width}`);
      if (c.x < bar.x - EPSILON || c.x + c.width > bar.x + bar.width + EPSILON)
        found.push(`${at} leaves its bar: ${c.x}..${c.x + c.width} in ${bar.x}..${bar.x + bar.width}`);
      if (i > 0 && !(c.x > shown[i - 1]!.x + shown[i - 1]!.width)) found.push(`${at} touches the one before`);
      const expected = between ? nameOfBeat(stored[i]!.tick, chart.timeSignature) : null;
      if (c.beat !== expected) found.push(`${at}: beat ${c.beat}, not ${expected}`);
    });
    const earlier = chart.measures.slice(0, m).some((x) => x.chords.length > 0);
    if (bar.repeats !== (stored.length === 0 && earlier)) found.push(`bar ${bar.number}: repeats ${bar.repeats}`);
  });
  return found;
}

/** "Four bars, or two if anything doesn't fit that way": what surely fits, judged by the rooms of the names. */
function tooFew(rows: Row[], width: number): string[] {
  const need = Math.max(...allBars(rows).map((b) => b.chords.reduce((sum, c) => sum + c.width + rows[0]!.size, rows[0]!.size)));
  const surely = [4, 2].find((n) => need <= (0.8 * width) / n);
  return surely && perRow(rows) < surely ? [`${perRow(rows)} bars in a row, though ${surely} fit (need ${need} of ${width})`] : [];
}

describe('random charts', () => {
  test.each(meters)('%s: every width and text size', (_name, meter) => {
    const problems: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const chart = randomChart(seed * 17 + meter.beats, meter);
      const table = widths.map((width) =>
        sizes.map((size) => {
          const rows = layoutChart(chart, width, size);
          for (const p of [...faults(chart, rows, width, size), ...tooFew(rows, width)])
            problems.push(`seed ${seed}, width ${width}, size ${size}: ${p}`);
          return { k: perRow(rows), used: rows[0]!.size };
        }),
      );
      // A wider screen never gets fewer bars or smaller text, and larger text never gets more bars.
      table.forEach((line, w) =>
        line.forEach(({ k, used }, s) => {
          const narrower = table[w - 1]?.[s];
          const smaller = line[s - 1];
          if (narrower && (k < narrower.k || used < narrower.used - EPSILON)) problems.push(`seed ${seed}: worse when wider, ${widths[w]} ${sizes[s]}`);
          if (smaller && (k > smaller.k || used < smaller.used - EPSILON)) problems.push(`seed ${seed}: worse with larger text, ${widths[w]} ${sizes[s]}`);
        }),
      );
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  test.each(meters)('%s: the drawings have no broken numbers, and every name', (_name, meter) => {
    for (let seed = 1; seed <= 4; seed++) {
      for (const [width, size] of [[300, 60], [393, 18], [760, 9]] as const) {
        for (const row of layoutChart(randomChart(seed, meter), width, size)) {
          const { svg, ratio } = drawChartRow(row, colors);
          expect(svg.startsWith('<svg')).toBe(true);
          expect(svg).not.toMatch(/NaN|Infinity|undefined|null/);
          expect(ratio).toBeCloseTo(row.width / row.height, 1);
          for (const c of row.bars.flatMap((b) => b.chords)) expect(svg).toContain(c.name);
        }
      }
    }
  });
});

describe('bars in a row', () => {
  test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 16])('%i bars with short names on a wide screen: rows of four', (count) => {
    const chart = chartOf(Array.from({ length: count }, (): Mark[] => [[0, 'C']]));
    const rows = layoutChart(chart, 760, 12);
    expect(rows.map((r) => r.bars.length)).toEqual(
      Array.from({ length: Math.ceil(count / 4) }, (_, i) => Math.min(4, count - 4 * i)),
    );
    // "A chart with fewer bars than fit in a row doesn't fill the row."
    for (const bar of allBars(rows)) {
      expect(bar.width).toBeLessThanOrEqual(190 + EPSILON);
      expect(bar.width).toBeGreaterThan(150);
    }
    expect(faults(chart, rows.length ? rows : [], 760, 12).filter((f) => !f.includes('bars in a row'))).toEqual([]);
  });

  test('one crowded bar changes the whole chart, and all bars stay equal', () => {
    const crowded = placesOf(fourFour).map((tick): Mark => [tick, 'C']);
    const chart = chartOf([[[0, 'C']], [[0, 'C']], [[0, 'C']], [[0, 'C']], [[0, 'C']], crowded]);
    const rows = layoutChart(chart, 360, 18);
    expect(perRow(rows)).toBeLessThan(4);
    expect(faults(chart, rows, 360, 18)).toEqual([]);
  });

  test('two, when four do not fit but two clearly do', () => {
    const chart = chartOf(Array.from({ length: 5 }, (): Mark[] => [[0, 'F#m7b5/C#'], [960, 'Hm7b5/F#']]));
    const rows = layoutChart(chart, 600, 18);
    expect(rows.map((r) => r.bars.length)).toEqual([2, 2, 1]);
    expect(rows[0]!.size).toBe(18);
  });

  test('what does not fit into a bar as wide as the row makes the whole chart smaller', () => {
    const chart = chartOf([[[0, 'C']], [[0, 'a very long free text to play softly']], [[0, 'G']]]);
    const rows = layoutChart(chart, 300, 60);
    expect(rows.map((r) => r.bars.length)).toEqual([1, 1, 1]);
    for (const row of rows) expect(row.size).toBeLessThan(60);
    expect(faults(chart, rows, 300, 60)).toEqual([]);
  });

  test.each(meters)('%s: a bar with every place taken by a long name still fits', (_name, meter) => {
    const chart = chartOf([placesOf(meter).map((tick): Mark => [tick, 'Hm7b5/F#'])], meter);
    for (const width of widths) {
      for (const size of sizes) expect(faults(chart, layoutChart(chart, width, size), width, size).filter((f) => !f.includes('text got smaller'))).toEqual([]);
    }
  });

  test('a chart without bars has no bars', () => {
    expect(allBars(layoutChart(chartOf([]), 360, 18))).toEqual([]);
  });
});

describe('where a chord stands', () => {
  const bar = (marks: Mark[], meter = fourFour, size = 12) => layoutChart(chartOf([marks], meter), 760, size)[0]!.bars[0]!;
  const startOf = (tick: number, meter = fourFour) => {
    const b = bar([[tick, 'C']], meter);
    return b.chords[0]!.x - b.x;
  };

  test.each(meters)('%s: halfway through the bar, it stands in the middle', (_name, meter) => {
    const b = bar([[length(meter) / 2, 'C']], meter);
    expect(b.chords[0]!.x - b.x).toBeCloseTo(b.width / 2, 0);
  });

  test('at the place of its time: the same time is the same distance', () => {
    const [a, b, c, d] = [startOf(0), startOf(480), startOf(960), startOf(1440)];
    expect(a!).toBeGreaterThanOrEqual(0);
    expect(a!).toBeLessThanOrEqual(12);
    expect(a!).toBeLessThan(b!);
    expect(c! - b!).toBeCloseTo(d! - c!, 0);
  });

  test('names that do not touch stay at their places', () => {
    const b = bar([[0, 'C'], [960, 'G']]);
    expect(byX(b).map((c) => c.x - b.x)).toEqual([startOf(0), startOf(960)]);
  });

  test('names that would touch are pushed apart, as little as needed', () => {
    const b = bar([[0, 'F#m7b5/C#'], [240, 'Hm7b5/F#']]);
    const [first, second] = byX(b);
    const gap = second!.x - first!.x - first!.width;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThanOrEqual(12);
  });

  test('a long name at the end of the bar is pushed back only as far as needed', () => {
    const b = bar([[0, 'C'], [1680, 'F#m7b5/C#']]);
    const [first, last] = byX(b);
    const room = b.x + b.width - last!.x - last!.width;
    expect(room).toBeGreaterThanOrEqual(-EPSILON);
    expect(room).toBeLessThanOrEqual(12);
    expect(first!.x - b.x).toBeCloseTo(startOf(0), 1);
  });
});

test('"A chord stands at the place of its time", whatever order the bar stores its chords in', () => {
  const chart = chartOf([[[1680, 'G'], [0, 'C'], [960, 'F']]]);
  const [bar] = layoutChart(chart, 760, 12)[0]!.bars;
  expect(byX(bar!).map((c) => c.name)).toEqual(['C', 'F', 'G']);
});

describe('"%" and the small beat numbers', () => {
  const layout = (bars: Mark[][], meter = fourFour) => allBars(layoutChart(chartOf(bars, meter), 760, 12));

  test('empty bars before the first chord stay empty, later ones repeat', () => {
    expect(layout([[], [], [[960, 'C']], [], [], [[0, 'G']], []]).map((b) => b.repeats)).toEqual([
      false, false, false, true, true, false, true,
    ]);
    expect(layout([[], [], [], []]).map((b) => b.repeats)).toEqual([false, false, false, false]);
  });

  test('the repeat goes on across rows', () => {
    const bars = layout([[[0, 'C']], [], [], [], [], []]);
    expect(bars.map((b) => b.repeats)).toEqual([false, true, true, true, true, true]);
  });

  test('a chord between two beats gives every chord of its bar a number, such as 1 and 4½', () => {
    const [a, b, c] = layout([[[0, 'C'], [1680, 'G']], [[0, 'C'], [1440, 'G']], [[240, 'F']]]);
    expect(byX(a!).map((x) => x.beat)).toEqual(['1', '4½']);
    expect(byX(b!).map((x) => x.beat)).toEqual([null, null]);
    expect(byX(c!).map((x) => x.beat)).toEqual(['1½']);
    const { svg } = drawChartRow(layoutChart(chartOf([[[0, 'C'], [1680, 'G']]]), 760, 12)[0]!, colors);
    expect(svg).toMatch(/>\s*4½\s*</);
    expect(svg).toMatch(/>\s*1\s*</);
  });

  test.each(meters)('%s: chords on the beats have no numbers', (_name, meter) => {
    const onBeats = placesOf(meter).filter((t) => t % beat(meter) === 0);
    const [b] = layout([onBeats.map((t): Mark => [t, 'C'])], meter);
    expect(b!.chords.map((c) => c.beat)).toEqual(onBeats.map(() => null));
  });

  test('2/2: the second quarter is between two beats', () => {
    const [b] = layout([[[0, 'C'], [480, 'G']]], { beats: 2, unit: 2 });
    expect(byX(b!).map((c) => c.beat)).toEqual(['1', '1½']);
  });
});

describe('drawing', () => {
  test('a repeated bar has a sign that an empty one has not', () => {
    const [row] = layoutChart(chartOf([[], [[0, 'C']], []]), 760, 12);
    const without = { ...row!, bars: row!.bars.map((b) => ({ ...b, repeats: false })) };
    expect(drawChartRow(row!, colors).svg.length).toBeGreaterThan(drawChartRow(without, colors).svg.length);
  });

  test.each(meters)('%s: the time signature is on the first row only', (name, meter) => {
    const rows = layoutChart(chartOf(Array.from({ length: 9 }, (): Mark[] => [[0, 'C']]), meter), 760, 12);
    expect(rows.map((r) => r.time)).toEqual([name, null, null]);
    expect(drawChartRow(rows[0]!, colors).svg).toContain(name);
    expect(drawChartRow(rows[1]!, colors).svg).not.toContain(`>${name}<`);
  });

  test.each([[360, 18], [300, 60]])('names are escaped (width %i, size %i)', (width, size) => {
    const rows = layoutChart(chartOf([[[0, '<b>&"']], [[0, "</text><script>'"]]]), width, size);
    const svg = rows.map((r) => drawChartRow(r, colors).svg).join('');
    expect(svg).not.toContain('<b>');
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('&"');
    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#)/);
  });

  test('the input is not changed', () => {
    const chart = randomChart(5, fourFour);
    const before = JSON.stringify(chart);
    layoutChart(chart, 360, 18).forEach((r) => drawChartRow(r, colors));
    expect(JSON.stringify(chart)).toBe(before);
  });
});
