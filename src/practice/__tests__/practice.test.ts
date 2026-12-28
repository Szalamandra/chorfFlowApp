// Written from "Practice" in PLAN.md.
import { estimateLength, formatLength, MAX_SECONDS, MIN_SECONDS, parseLength, stepLength } from '@/practice/length';
import { lineAt, stack, usualHeight, type LineBox } from '@/practice/scroll';
import { buildTimeline, evenShares, placeAt, sameTime, tapTime, timeAt as timelineTimeAt } from '@/practice/timeline';

const box = (id: string, top: number, bottom: number): LineBox => ({ id, top, bottom });

/** A song without times, which scrolls evenly. */
const even = (lines: LineBox[], length: number) =>
  buildTimeline({ clock: 'height', shares: evenShares(lines), stops: [], lines, length, repeats: true });
const timeAt = (lines: LineBox[], y: number, length: number) => timelineTimeAt(even(lines, length), y, 0);
/** Where the text is after `seconds` more. */
const advance = (lines: LineBox[], y: number, seconds: number, length: number) => {
  const song = even(lines, length);
  return placeAt(song, Math.min(length, timelineTimeAt(song, y, 0) + seconds));
};
/** The point that a tap at `y` brings to the guide. */
const landing = (lines: LineBox[], y: number) => {
  const song = even(lines, 100);
  return placeAt(song, tapTime(song, 0, y, 0));
};
const samePlace = (before: LineBox[], after: LineBox[], y: number) => {
  const [old, now] = [even(before, 100), even(after, 70)];
  return placeAt(now, sameTime(old, now, timelineTimeAt(old, y, 0)));
};

// Two lines that touch, then a gap from 200 to 220, then a third line.
const LINES = [box('a', 100, 140), box('b', 140, 200), box('c', 220, 260)];
const ONE = [box('a', 40, 90)];

describe('song length', () => {
  test('"A length is at least 0:10 and at most 60:00"', () => {
    expect(MIN_SECONDS).toBe(10);
    expect(MAX_SECONDS).toBe(3600);
  });

  test.each([
    [0, 10],
    [1, 10],
    [2, 12],
    [10, 60],
    [37, 222],
    [600, 3600],
    [601, 3600],
    [10000, 3600],
  ])('"6 seconds for each line on the screen": %i lines are %i s', (lines, seconds) => {
    expect(estimateLength(lines)).toBe(seconds);
  });

  test.each<[number, -1 | 1, number]>([
    [225, 1, 230],
    [225, -1, 220],
    [227, 1, 230],
    [227, -1, 225],
    [229, 1, 230],
    [221, -1, 220],
    [10, -1, 10],
    [12, -1, 10],
    [10, 1, 15],
    [3600, 1, 3600],
    [3598, 1, 3600],
    [3600, -1, 3595],
  ])('"next lower or higher multiple of 5": %i, %i gives %i', (from, direction, to) => {
    expect(stepLength(from, direction)).toBe(to);
  });

  test.each([
    ['3:45', 225],
    ['3.45', 225],
    ['3,45', 225],
    ['0:30', 30],
    ['0.30', 30],
    ['0,30', 30],
    ['1:00', 60],
    ['3:05', 185],
    ['3:59', 239],
    ['12:00', 720],
    ['3', 180],
    ['1', 60],
    ['10', 600],
    ['0:10', 10],
    ['60:00', 3600],
    ['60', 3600],
  ])('typed "%s" is %i s', (text, seconds) => {
    expect(parseLength(text)).toBe(seconds);
  });

  test.each([
    '3:75',
    '3:60',
    '3:5',
    '3.5',
    '3,5',
    '3:450',
    '3:',
    ':45',
    '3:45:00',
    '3;45',
    '-3',
    '-3:45',
    '',
    '   ',
    'abc',
    '3:ab',
    '3:45x',
    '0',
    '0:05',
    '0:09',
    '60:01',
    '61',
    '100:00',
  ])('typed "%s" is not a length', (text) => {
    expect(parseLength(text)).toBeNull();
  });

  test.each([
    [0, '0:00'],
    [10, '0:10'],
    [59.999, '0:59'],
    [60, '1:00'],
    [65, '1:05'],
    [225, '3:45'],
    [225.9, '3:45'],
    [600, '10:00'],
    [3600, '60:00'],
  ])('%d s is shown as %s', (seconds, text) => {
    expect(formatLength(seconds)).toBe(text);
  });
});

describe('the reading guide', () => {
  test.each([
    [-50, 0],
    [99.9, 0],
    [100, 0],
    [139.9, 0],
    [140, 1],
    [200, 1],
    [210, 1],
    [219.9, 1],
    [220, 2],
    [260, 2],
    [1000, 2],
  ])('"the last one whose top has reached it": at %d it is line %i', (y, index) => {
    expect(lineAt(LINES, y)).toBe(index);
  });

  test('one line, and no lines', () => {
    for (const y of [0, 40, 60, 90, 500]) expect(lineAt(ONE, y)).toBe(0);
    expect(lineAt([], 0)).toBe(-1);
    expect(lineAt([], 100)).toBe(-1);
  });
});

describe('scrolling', () => {
  // 160 points in 16 seconds: 10 points a second.
  test.each([
    [100, 0, 100],
    [100, 3, 130],
    [130, 1, 140],
    [200, 1, 210],
    [210, 1.5, 225],
    [0, 0, 100],
    [0, 2, 120],
    [250, 5, 260],
    [100, 16, 260],
    [100, 1000, 260],
    [260, 1, 260],
    [500, 0, 260],
    [500, 1, 260],
  ])('from %d, after %d s the text is at %d', (y, seconds, expected) => {
    expect(advance(LINES, y, seconds, 16)).toBeCloseTo(expected);
  });

  test.each([
    [0, 0],
    [100, 0],
    [130, 3],
    [210, 11],
    [260, 16],
    [999, 16],
  ])('at %d, %d s have passed', (y, seconds) => {
    expect(timeAt(LINES, y, 16)).toBeCloseTo(seconds);
  });

  test('one line takes the whole length too', () => {
    expect(advance(ONE, 40, 5, 10)).toBeCloseTo(65);
    expect(advance(ONE, 40, 10, 10)).toBeCloseTo(90);
    expect(timeAt(ONE, 65, 10)).toBeCloseTo(5);
  });

  test.each([0.5, 1, 3.7])(
    '"the text size ... never change how long the song takes": scale %d, in steps of 1/60 s',
    (scale) => {
      const lines = LINES.map((line) => box(line.id, line.top * scale, line.bottom * scale));
      const length = 30;
      let y = 100 * scale;
      for (let step = 1; step <= length * 60; step += 1) {
        y = advance(lines, y, 1 / 60, length);
        if (step === (length * 60) / 2) expect(y).toBeCloseTo(180 * scale);
        if (step === (length - 1) * 60) expect(y).toBeCloseTo((260 - 160 / length) * scale);
      }
      expect(y).toBeCloseTo(260 * scale);
      expect(timeAt(lines, y, length)).toBeCloseTo(length);
    },
  );

  test('time and advance agree', () => {
    for (const t of [0, 0.25, 7, 100, 224.5, 225]) {
      expect(timeAt(LINES, advance(LINES, 100, t, 225), 225)).toBeCloseTo(t);
    }
    expect(timeAt(LINES, advance(LINES, 210, 2, 16), 16)).toBeCloseTo(timeAt(LINES, 210, 16) + 2);
  });
});

describe('a tap', () => {
  test.each([
    [0, 100],
    [99, 100],
    [100, 100],
    [120, 120],
    [140, 140],
    [170, 170],
    [201, 220],
    [219, 220],
    [220, 220],
    [240, 240],
    [261, 220],
    [999, 220],
  ])('at %d brings %d to the guide', (y, expected) => {
    expect(landing(LINES, y)).toBeCloseTo(expected);
  });

  test('above and below a single line leads to its top', () => {
    expect(landing(ONE, 0)).toBe(40);
    expect(landing(ONE, 75)).toBeCloseTo(75);
    expect(landing(ONE, 200)).toBe(40);
  });
});

describe('"the same line stays at the guide, at the same part of its height"', () => {
  const bigger = [box('a', 0, 80), box('b', 80, 200), box('c', 240, 320)];

  test.each([
    [100, 0],
    [120, 40],
    [140, 80],
    [155, 110],
    [230, 260],
  ])('%d becomes %d', (y, expected) => {
    expect(samePlace(LINES, bigger, y)).toBeCloseTo(expected);
    expect(samePlace(bigger, LINES, expected)).toBeCloseTo(y);
  });

  test('lines are matched by id, not by their number', () => {
    const after = [box('new', 0, 30), box('a', 30, 50), box('b', 50, 80), box('c', 90, 130)];
    expect(samePlace(LINES, after, 170)).toBeCloseTo(65);
    expect(samePlace(LINES, after, 240)).toBeCloseTo(110);
  });

  // The rule names the line that takes over, but not the part of its height, so only the box is checked.
  test.each<[string, number, LineBox[], number, number]>([
    ['the line before it', 170, [box('a', 0, 50), box('c', 70, 100)], 0, 50],
    ['the nearest line before it', 240, [box('a', 0, 50), box('b', 60, 90)], 60, 90],
    ['two lines back', 240, [box('a', 10, 50), box('z', 60, 90)], 10, 50],
    ['or else the first line', 120, [box('b', 300, 340), box('c', 360, 400)], 300, 340],
  ])('a line that is no longer shown: %s', (_, y, after, top, bottom) => {
    const result = samePlace(LINES, after, y);
    expect(result).toBeGreaterThanOrEqual(top);
    expect(result).toBeLessThanOrEqual(bottom);
  });
});

describe('usualHeight', () => {
  const items = ['head', 'a', 'b', 'c', 'd'].map((id, i) => ({ id, gap: 0, isLine: i > 0 }));

  test('is unknown until everything at the start of the page has been drawn', () => {
    expect(usualHeight(items, new Map(), 3)).toBeUndefined();
    expect(usualHeight(items, new Map([['head', 200], ['a', 40]]), 3)).toBeUndefined();
  });

  test('is the average of the drawn lines, without the heading', () => {
    expect(usualHeight(items, new Map([['head', 200], ['a', 40], ['b', 60]]), 3)).toBe(50);
    expect(usualHeight(items, new Map([['head', 200], ['a', 40], ['b', 60], ['c', 80]]), 3)).toBe(60);
  });

  test('a song with only a heading has none', () => {
    expect(usualHeight(items.slice(0, 1), new Map([['head', 200]]), 3)).toBeUndefined();
  });
});

describe('stack', () => {
  const items = [
    { id: 'head', gap: 0, isLine: false },
    { id: 'label', gap: 20, isLine: false },
    { id: 'a', gap: 10, isLine: true },
    { id: 'b', gap: 10, isLine: true },
  ];

  test('lines stand below everything above them, with their gaps', () => {
    const heights = new Map([['head', 100], ['label', 15], ['a', 40], ['b', 60], ['gone', 500]]);
    expect(stack(items, heights)).toEqual([
      { id: 'a', top: 145, bottom: 185 },
      { id: 'b', top: 195, bottom: 255 },
    ]);
  });

  test('nothing is placed while a height is missing', () => {
    expect(stack(items, new Map([['head', 100], ['a', 40], ['b', 60]]))).toBeNull();
    expect(stack([], new Map())).toEqual([]);
    // A long song is drawn in steps. The lines that aren't there yet take the usual height.
    expect(stack(items, new Map([['head', 100], ['a', 40], ['b', 60]]), 50)).toHaveLength(items.filter(({ isLine }) => isLine).length);
  });
});
