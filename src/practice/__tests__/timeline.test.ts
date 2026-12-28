// Written from "Practice", "Practice: playing in real time" and "Practice: what lights up" in PLAN.md.
import type { LineBox } from '@/practice/scroll';
import {
  barShares,
  buildTimeline,
  evenShares,
  hasRepeats,
  leaps,
  lightAt,
  passAt,
  placeAt,
  repeatAt,
  repeatTimes,
  sameTime,
  sharedTime,
  tappedShares,
  tapTime,
  timeAt,
  type Stop,
  type Tap,
  type Timeline,
  type Timing,
} from '@/practice/timeline';

const box = (id: string, top: number, bottom: number): LineBox => ({ id, top, bottom });
/** Lines of 40 points that touch, the first at 100. */
const boxes = (...ids: string[]) => ids.map((id, i) => box(id, 100 + 40 * i, 140 + 40 * i));

const words = (id: string, weight = 6): Stop => ({ id, lines: [id], weight, bars: [], chords: [] });
/** A row of bars, 2 s and 100 points each. All rows with the same `part` are one block. */
const row = (id: string, part: string, count: number, chords: Stop['chords'] = []): Stop => ({
  id,
  lines: [part],
  weight: 2 * count,
  bars: Array.from({ length: count }, (_, i) => 10 + 100 * i),
  chords,
});

const taps = (...list: [string, number][]): Tap[] => list.map(([line, at]) => ({ line, at }));
const timing = (list: Tap[], end: number, skipped: string[] = []): Timing => ({ taps: list, end, skipped });

type Options = { order?: string[]; repeats?: boolean; length?: number; lines?: LineBox[] };
/** A tapped song. Without a length of its own, the times of the timeline are the tapped ones. */
function tapped(stops: Stop[], times: Timing, { order, repeats = true, length, lines }: Options = {}): Timeline {
  const shares = tappedShares(stops, order ?? [...new Set(stops.flatMap((stop) => stop.lines))], times);
  return buildTimeline({
    clock: 'taps',
    shares,
    stops,
    lines: lines ?? boxes(...stops.map((stop) => stop.id)),
    length: length ?? sharedTime(shares, repeats),
    repeats,
  });
}

/** What is played and when, as [line, start, end]. Passes that take no time are left out. */
function expectPlayed(timeline: Timeline, expected: [string, number, number][]) {
  const passes = timeline.passes.filter((pass) => pass.end - pass.start > 1e-9);
  expect(passes.map((pass) => pass.id)).toEqual(expected.map(([id]) => id));
  passes.forEach((pass, i) => {
    expect(pass.start).toBeCloseTo(expected[i]![1]);
    expect(pass.end).toBeCloseTo(expected[i]![2]);
  });
}

const inRepeat = (timeline: Timeline) => timeline.passes.map((pass) => pass.repeat >= 0);

const ABC = [words('a'), words('b'), words('c')];
const ABCD = [...ABC, words('d')];

/** a b c, then b c again, then d. */
const CHORUS = timing(taps(['a', 0], ['b', 10], ['c', 20], ['b', 30], ['c', 40], ['d', 50]), 60);

describe('even scrolling', () => {
  // A gap from 200 to 220. From the top of the first line to the bottom of the last are 160 points.
  const lines = [box('a', 100, 140), box('b', 140, 200), box('c', 220, 260)];
  const even = (length: number, on: LineBox[] = lines) =>
    buildTimeline({ clock: 'height', shares: evenShares(on), stops: [], lines: on, length, repeats: true });

  test.each([
    [0, 100],
    [40, 140],
    [110, 210],
    [160, 260],
  ])('"at an even speed": after %i s of 160 the guide is at %i', (time, y) => {
    expect(placeAt(even(160), time)).toBeCloseTo(y);
    expect(timeAt(even(160), y, 0)).toBeCloseTo(time);
  });

  test('a longer length is a slower speed', () => {
    expect(placeAt(even(320), 80)).toBeCloseTo(140);
    expect(timeAt(even(320), 210, 0)).toBeCloseTo(220);
  });

  test('above the first line the time is 0, below the last one it is the end', () => {
    expect(timeAt(even(160), 0, 99)).toBeCloseTo(0);
    expect(timeAt(even(160), 500, 0)).toBeCloseTo(160);
  });

  test('has no repeats', () => {
    expect(hasRepeats(evenShares(lines))).toBe(false);
    expect(repeatAt(even(160), 50)).toBe(-1);
  });

  test('when a line is hidden, the same line stays at the guide at the same part of its height', () => {
    const after = [box('a', 100, 140), box('c', 160, 200)];
    const [old, now] = [even(160), even(100, after)];
    expect(placeAt(now, sameTime(old, now, timeAt(old, 240, 0)))).toBeCloseTo(180); // half of c
  });

  test('"If that line is no longer shown, the top of the nearest line before it takes its place"', () => {
    const after = [box('a', 100, 140), box('c', 160, 200)];
    const [old, now] = [even(160), even(100, after)];
    expect(placeAt(now, sameTime(old, now, timeAt(old, 170, 0)))).toBeCloseTo(100);
  });

  test('no lines: no pass', () => {
    expect(passAt(even(10, []).passes, 3)).toBe(-1);
  });
});

describe('tapped times', () => {
  const times = timing(taps(['a', 0], ['b', 10], ['c', 16]), 30);

  test('every line lasts from its tap to the next one', () => {
    const shares = tappedShares(ABC, ['a', 'b', 'c'], times);
    expect(shares.map(({ stop, from, to }) => [stop, from, to])).toEqual([
      [0, 0, 10],
      [1, 10, 16],
      [2, 16, 30],
    ]);
    expect(sharedTime(shares, true)).toBeCloseTo(30);
    expect(sharedTime(shares, false)).toBeCloseTo(30);
    expect(hasRepeats(shares)).toBe(false);
    const timeline = tapped(ABC, times);
    expect(timeline.clock).toBe('taps');
    expect(timeline.length).toBeCloseTo(30);
    expectPlayed(timeline, [['a', 0, 10], ['b', 10, 16], ['c', 16, 30]]);
  });

  test('"Each line reaches the guide at its time, and moves evenly past it"', () => {
    const timeline = tapped(ABC, times);
    expect(placeAt(timeline, 0)).toBeCloseTo(100);
    expect(placeAt(timeline, 5)).toBeCloseTo(120);
    expect(placeAt(timeline, 10)).toBeCloseTo(140);
    expect(placeAt(timeline, 13)).toBeCloseTo(160);
    expect(placeAt(timeline, 23)).toBeCloseTo(200);
    expect(placeAt(timeline, 30)).toBeCloseTo(220);
  });

  test('passAt gives the pass at a time', () => {
    const { passes } = tapped(ABC, times);
    expect([0, 9.9, 10, 15.9, 16, 29].map((time) => passAt(passes, time))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(passAt([], 0)).toBe(-1);
  });

  test('intro: "Until the first line begins, the text waits at that line"', () => {
    const timeline = tapped(ABC, timing(taps(['a', 8], ['b', 14], ['c', 20]), 26));
    expect(timeline.length).toBeCloseTo(26);
    expect(placeAt(timeline, 0)).toBeCloseTo(100);
    expect(placeAt(timeline, 7.9)).toBeCloseTo(100);
    expect(placeAt(timeline, 11)).toBeCloseTo(120);
    expect(passAt(timeline.passes, 3)).toBe(0);
  });

  test.each([
    [60, 2],
    [15, 0.5],
  ])('"A shorter or longer length makes the whole song faster or slower": %i s', (length, factor) => {
    const timeline = tapped(ABC, timing(taps(['a', 4], ['b', 10], ['c', 16]), 30), { length });
    expectPlayed(timeline, [
      ['a', 4 * factor, 10 * factor],
      ['b', 10 * factor, 16 * factor],
      ['c', 16 * factor, 30 * factor],
    ]);
    expect(timeline.length).toBeCloseTo(length);
    expect(placeAt(timeline, 13 * factor)).toBeCloseTo(160);
  });
});

describe('repeats', () => {
  test('"A repeat begins when the text goes back" and ends below everything played before it', () => {
    const shares = tappedShares(ABCD, ['a', 'b', 'c', 'd'], CHORUS);
    expect(hasRepeats(shares)).toBe(true);
    expect(sharedTime(shares, true)).toBeCloseTo(60);
    expect(sharedTime(shares, false)).toBeCloseTo(40);
    const timeline = tapped(ABCD, CHORUS);
    expect(inRepeat(timeline)).toEqual([false, false, false, true, true, false]);
    expect(timeline.passes[3]!.repeat).toBe(timeline.passes[4]!.repeat);
    expect(repeatTimes(timeline, timeline.passes[3]!.repeat)).toEqual({ start: 30, end: 50 });
    expect(placeAt(timeline, 25)).toBeCloseTo(200);
    expect(placeAt(timeline, 35)).toBeCloseTo(160);
  });

  test('"A song without its repeats only moves down. It is shorter by their time"', () => {
    const timeline = tapped(ABCD, CHORUS, { repeats: false });
    expectPlayed(timeline, [['a', 0, 10], ['b', 10, 20], ['c', 20, 30], ['d', 30, 40]]);
    expect(timeline.length).toBeCloseTo(40);
    expect(placeAt(timeline, 30)).toBeCloseTo(220);
    for (const time of [0, 15, 25, 35]) expect(repeatAt(timeline, time)).toBe(-1);
  });

  test('without repeats and slower, the length counts only what is played', () => {
    const timeline = tapped(ABCD, CHORUS, { repeats: false, length: 80 });
    expectPlayed(timeline, [['a', 0, 20], ['b', 20, 40], ['c', 40, 60], ['d', 60, 80]]);
  });

  test('two repeats have their own numbers', () => {
    const times = timing(taps(['a', 0], ['b', 10], ['a', 20], ['b', 30], ['c', 40], ['d', 50], ['c', 60], ['d', 70]), 80);
    const timeline = tapped(ABCD, times);
    expect(inRepeat(timeline)).toEqual([false, false, true, true, false, false, true, true]);
    const [first, second] = [timeline.passes[2]!.repeat, timeline.passes[6]!.repeat];
    expect(first).not.toBe(second);
    expect(repeatTimes(timeline, first)).toEqual({ start: 20, end: 40 });
    expect(repeatTimes(timeline, second)).toEqual({ start: 60, end: 80 });
    expect(sharedTime(tappedShares(ABCD, ['a', 'b', 'c', 'd'], times), false)).toBeCloseTo(40);
    expectPlayed(tapped(ABCD, times, { repeats: false }), [['a', 0, 10], ['b', 10, 20], ['c', 20, 30], ['d', 30, 40]]);
  });

  test('a repeat inside a repeat goes on until the text is below everything played before', () => {
    // a b c | a b b c | d
    const times = timing(taps(['a', 0], ['b', 10], ['c', 20], ['a', 30], ['b', 40], ['b', 50], ['c', 60], ['d', 70]), 80);
    const timeline = tapped(ABCD, times);
    expect(inRepeat(timeline)).toEqual([false, false, false, true, true, true, true, false]);
    expect(repeatTimes(timeline, repeatAt(timeline, 25))).toEqual({ start: 30, end: 70 });
    expectPlayed(tapped(ABCD, times, { repeats: false }), [['a', 0, 10], ['b', 10, 20], ['c', 20, 30], ['d', 30, 40]]);
  });

  test('a repeat at the very end ends with the song', () => {
    const times = timing(taps(['a', 0], ['b', 10], ['c', 20], ['b', 30], ['c', 40]), 50);
    const timeline = tapped(ABC, times);
    expect(inRepeat(timeline)).toEqual([false, false, false, true, true]);
    expect(repeatTimes(timeline, timeline.passes[3]!.repeat)).toEqual({ start: 30, end: 50 });
    expect(repeatAt(timeline, 25)).toBe(timeline.passes[3]!.repeat);
    const without = tapped(ABC, times, { repeats: false });
    expect(without.length).toBeCloseTo(30);
    expectPlayed(without, [['a', 0, 10], ['b', 10, 20], ['c', 20, 30]]);
  });

  test('"or when a line is played twice in a row"', () => {
    const times = timing(taps(['a', 0], ['b', 10], ['b', 20], ['c', 30]), 40);
    const timeline = tapped(ABC, times);
    expect(inRepeat(timeline)).toEqual([false, false, true, false]);
    expect(repeatTimes(timeline, timeline.passes[2]!.repeat)).toEqual({ start: 20, end: 30 });
    expect(leaps(timeline, 15, 25)).toBe(true);
    expect(placeAt(timeline, 20)).toBeCloseTo(140);
    expectPlayed(tapped(ABC, times, { repeats: false }), [['a', 0, 10], ['b', 10, 20], ['c', 20, 30]]);
  });

  test('"One tap skips a repeat, from the moment when the line before it begins until it is over"', () => {
    const timeline = tapped(ABCD, CHORUS);
    const repeat = timeline.passes[3]!.repeat;
    expect([0, 19.9].map((time) => repeatAt(timeline, time))).toEqual([-1, -1]);
    expect([20, 29.9, 30, 45, 49.9].map((time) => repeatAt(timeline, time))).toEqual([repeat, repeat, repeat, repeat, repeat]);
    expect([50, 55].map((time) => repeatAt(timeline, time))).toEqual([-1, -1]);
  });

  test('leaps only where the text does not simply move on', () => {
    const timeline = tapped(ABCD, CHORUS);
    expect(leaps(timeline, 5, 15)).toBe(false);
    expect(leaps(timeline, 12, 18)).toBe(false);
    expect(leaps(timeline, 25, 35)).toBe(true);
    expect(leaps(timeline, 45, 55)).toBe(false);
    expect(leaps(tapped(ABCD, CHORUS, { repeats: false }), 25, 35)).toBe(false);
  });
});

describe('lines without a time, hidden, deleted and skipped', () => {
  test('a new or split line shares the time of the tapped line above it, by estimated length', () => {
    const times = timing(taps(['a', 0], ['c', 12]), 20);
    expectPlayed(tapped(ABC, times), [['a', 0, 6], ['b', 6, 12], ['c', 12, 20]]);
    expectPlayed(tapped([words('a', 6), words('b', 3), words('c')], times), [['a', 0, 8], ['b', 8, 12], ['c', 12, 20]]);
  });

  test('a line played twice shares both of its times', () => {
    const times = timing(taps(['a', 0], ['c', 10], ['a', 20], ['c', 30]), 40);
    expectPlayed(tapped(ABC, times), [
      ['a', 0, 5], ['b', 5, 10], ['c', 10, 20], ['a', 20, 25], ['b', 25, 30], ['c', 30, 40],
    ]);
  });

  test('"Lines above the first tapped line share the time before it"', () => {
    const times = timing(taps(['c', 12]), 20);
    expectPlayed(tapped(ABC, times), [['a', 0, 6], ['b', 6, 12], ['c', 12, 20]]);
  });

  test('the time of a hidden line goes to the line that was playing before it', () => {
    const times = timing(taps(['a', 0], ['b', 10], ['c', 20]), 30);
    expectPlayed(tapped([words('a'), words('c')], times, { order: ['a', 'b', 'c'] }), [['a', 0, 20], ['c', 20, 30]]);
  });

  test('the time of a deleted line goes to the line that was playing before it', () => {
    const times = timing(taps(['a', 0], ['gone', 10], ['c', 20]), 30);
    expectPlayed(tapped([words('a'), words('c')], times), [['a', 0, 20], ['c', 20, 30]]);
  });

  test('"the line that was playing before" is the one in the order of playing', () => {
    // a c, then a again, then the hidden b
    const times = timing(taps(['a', 0], ['c', 10], ['a', 20], ['b', 30]), 40);
    expectPlayed(tapped([words('a'), words('c')], times, { order: ['a', 'b', 'c'] }), [['a', 0, 10], ['c', 10, 20], ['a', 20, 40]]);
  });

  test.each([
    ['hidden', ['a', 'b', 'c']],
    ['deleted', ['b', 'c']],
  ])('%s first line: "the text waits longer at the first line"', (_, order) => {
    const times = timing(taps(['a', 0], ['b', 10], ['c', 20]), 30);
    const timeline = tapped([words('b'), words('c')], times, { order });
    expect(timeline.length).toBeCloseTo(30);
    expect(placeAt(timeline, 0)).toBeCloseTo(100);
    expect(placeAt(timeline, 9)).toBeCloseTo(100);
    expect(placeAt(timeline, 20)).toBeCloseTo(140);
    expect(passAt(timeline.passes, 5)).toBe(0);
  });

  test('a hidden tapped line with a shown untapped line after it', () => {
    // How b's time is split between a and c isn't clear from the rules; a, c and d must be played in this order.
    const times = timing(taps(['a', 0], ['b', 10], ['d', 30]), 40);
    const timeline = tapped([words('a'), words('c'), words('d')], times, { order: ['a', 'b', 'c', 'd'] });
    const played = timeline.passes.filter((pass) => pass.end > pass.start);
    expect(played.map((pass) => pass.id)).toEqual(['a', 'c', 'd']);
    expect(played[1]!.end).toBeCloseTo(30);
    expect(played[2]!.end).toBeCloseTo(40);
  });

  test('a skipped line is not played', () => {
    const times = timing(taps(['a', 0], ['c', 10]), 20, ['b']);
    expectPlayed(tapped(ABC, times), [['a', 0, 10], ['c', 10, 20]]);
  });

  test('skipped lines at the end are not played', () => {
    const times = timing(taps(['a', 0], ['b', 10]), 20, ['c', 'd']);
    expectPlayed(tapped(ABCD, times), [['a', 0, 10], ['b', 10, 20]]);
  });
});

describe('rows of bars and typed tabs', () => {
  const stops = [row('r1', 'p', 4), row('r2', 'p', 2), words('w')];
  const times = timing(taps(['p', 0], ['w', 12]), 18);

  test('"The rows of a chart share its time by the number of their bars"', () => {
    const timeline = tapped(stops, times);
    expectPlayed(timeline, [['r1', 0, 8], ['r2', 8, 12], ['w', 12, 18]]);
    expect(timeline.passes.map((pass) => pass.repeat)).toEqual([-1, -1, -1]);
    expect(hasRepeats(tappedShares(stops, ['p', 'w'], times))).toBe(false);
  });

  test('rows of one part are not a line played twice, but the whole part played again is a repeat', () => {
    const again = timing(taps(['p', 0], ['p', 12], ['w', 24]), 30);
    const timeline = tapped(stops, again);
    expectPlayed(timeline, [['r1', 0, 8], ['r2', 8, 12], ['r1', 12, 20], ['r2', 20, 24], ['w', 24, 30]]);
    expect(inRepeat(timeline)).toEqual([false, false, true, true, false]);
  });

  test('neighbouring lines of a typed tab need one tap and count as one line', () => {
    const tab: Stop = { id: 't1', lines: ['t1', 't2', 't3'], weight: 6, bars: [], chords: [] };
    const all = [words('a'), tab, words('b')];
    const timeline = tapped(all, timing(taps(['a', 0], ['t1', 10], ['b', 22]), 30));
    expectPlayed(timeline, [['a', 0, 10], ['t1', 10, 22], ['b', 22, 30]]);
    expect(placeAt(timeline, 16)).toBeCloseTo(160);
  });

  test.each([
    [24, [['r1', 0, 16], ['r2', 16, 24]]],
    [6, [['r1', 0, 4], ['r2', 4, 6]]],
  ] as [number, [string, number, number][]][])('only bars: real durations scaled to %i s', (length, expected) => {
    const bars = stops.slice(0, 2);
    const shares = barShares(bars);
    expect(sharedTime(shares, true)).toBeCloseTo(12);
    expect(hasRepeats(shares)).toBe(false);
    const timeline = buildTimeline({ clock: 'bars', shares, stops: bars, lines: boxes('r1', 'r2'), length, repeats: true });
    expectPlayed(timeline, expected);
  });
});

describe('taps in the text', () => {
  const lines = [box('a', 100, 140), box('b', 140, 200), box('c', 220, 260)];
  const timeline = tapped(ABC, timing(taps(['a', 5], ['b', 10], ['c', 20]), 30), { lines });

  test.each([
    ['on the first line', 130, 5],
    ['on a line', 190, 10],
    ['in a gap: the next line', 210, 20],
    ['above the first line', 20, 0],
    ['below the last line', 500, 20],
  ])('%s leads to the start of a line, or of the song', (_, y, time) => {
    expect(tapTime(timeline, 0, y, 0)).toBeCloseTo(time);
    expect(tapTime(timeline, 0, y, 29)).toBeCloseTo(time);
  });

  test('"When a line is played more than once, the time nearest to the current one counts"', () => {
    const song = tapped(ABCD, CHORUS);
    expect(tapTime(song, 0, 160, 0)).toBeCloseTo(10);
    expect(tapTime(song, 0, 160, 28)).toBeCloseTo(30);
    expect(tapTime(song, 0, 200, 25)).toBeCloseTo(20);
    expect(tapTime(song, 0, 200, 55)).toBeCloseTo(40);
  });

  test('"A line that isn\'t played leads to the next line that is"', () => {
    const song = tapped(ABC, timing(taps(['a', 0], ['c', 10]), 20, ['b']));
    expect(tapTime(song, 0, 160, 0)).toBeCloseTo(10);
  });

  test('"or else to the last one before it"', () => {
    const song = tapped(ABC, timing(taps(['a', 0], ['b', 10]), 20, ['c']));
    expect(tapTime(song, 0, 200, 0)).toBeCloseTo(10);
  });

  test.each([
    [0, 0],
    [10, 0],
    [150, 2],
    [210, 4],
    [400, 6],
  ])('in a row of bars at x %i the tapped bar starts at %i s', (x, time) => {
    const song = tapped([row('r1', 'p', 4)], timing(taps(['p', 0]), 8));
    expect(tapTime(song, x, 120, 0)).toBeCloseTo(time);
  });

  test('timeAt gives the time when y is at the guide, the nearest of several', () => {
    const song = tapped(ABCD, CHORUS);
    expect(timeAt(song, 160, 0)).toBeCloseTo(15);
    expect(timeAt(song, 160, 45)).toBeCloseTo(35);
    expect(timeAt(song, 120, 59)).toBeCloseTo(5);
    expect(timeAt(song, 0, 45)).toBeCloseTo(0);
  });
});

describe('keeping the time', () => {
  const on = tapped(ABCD, CHORUS);
  const off = tapped(ABCD, CHORUS, { repeats: false });

  test.each([
    [5, 5],
    [15, 15],
    [55, 35],
  ])('repeats switched off outside a repeat: %i s is the same place at %i s', (before, after) => {
    expect(sameTime(on, off, before)).toBeCloseTo(after);
  });

  test('repeats switched on again after the repeat', () => {
    expect(sameTime(off, on, 35)).toBeCloseTo(55);
  });

  test('"When ... the shown layers or the screen change, the time stays the same": a line is hidden', () => {
    const times = timing(taps(['a', 0], ['b', 10], ['c', 20]), 30);
    const before = tapped(ABC, times);
    const after = tapped([words('a'), words('c')], times, { order: ['a', 'b', 'c'] });
    for (const time of [0, 5, 15, 25]) expect(sameTime(before, after, time)).toBeCloseTo(time);
  });

  test('the time stays the same when the rows are divided differently', () => {
    const times = timing(taps(['p', 0], ['w', 12]), 18);
    const before = tapped([row('r1', 'p', 4), row('r2', 'p', 2), words('w')], times);
    const after = tapped([row('s1', 'p', 2), row('s2', 'p', 2), row('s3', 'p', 2), words('w')], times);
    for (const time of [1, 5, 9, 15]) expect(sameTime(before, after, time)).toBeCloseTo(time);
  });
});

describe('what lights up', () => {
  // Bars of 2 s. Chords of r1 start at 0, 3 and 6 s, the one of r2 at 10 s.
  const stops = [
    row('r1', 'p', 4, [{ id: 'x1', at: 0 }, { id: 'x2', at: 0.375 }, { id: 'x3', at: 0.75 }]),
    row('r2', 'p', 2, [{ id: 'y1', at: 0.5 }]),
    words('w'),
  ];
  const timeline = tapped(stops, timing(taps(['p', 0], ['w', 12]), 18));

  test.each<[number, number, string | null]>([
    [0, 0, 'x1'],
    [1.9, 0, 'x1'],
    [2.5, 1, null],
    [3.5, 1, 'x2'],
    [4.5, 2, null],
    [6.5, 3, 'x3'],
    [8.5, 0, null],
    [10.5, 1, 'y1'],
    [13, -1, null],
  ])('at %f s the bar is %i and the chord %s', (time, bar, chord) => {
    expect(lightAt(timeline, time)).toEqual({ bar, chord });
  });

  test('the passes know when the chords of a chart start', () => {
    expect(timeline.passes[0]!.chords).toEqual([
      { id: 'x1', start: 0 },
      { id: 'x2', start: 3 },
      { id: 'x3', start: 6 },
    ]);
  });

  test('slower, the chords start later', () => {
    const slow = tapped(stops, timing(taps(['p', 0], ['w', 12]), 18), { length: 36 });
    expect(lightAt(slow, 5)).toEqual({ bar: 1, chord: null });
    expect(lightAt(slow, 7)).toEqual({ bar: 1, chord: 'x2' });
  });

  test('before the first line begins, no bar and no chord lights up', () => {
    const later = tapped(stops, timing(taps(['p', 4], ['w', 16]), 22));
    expect(lightAt(later, 1)).toEqual({ bar: -1, chord: null });
    expect(lightAt(later, 4.5)).toEqual({ bar: 0, chord: 'x1' });
  });

  test('above words, the chord with a tap that started last lights up', () => {
    const list: Tap[] = [{ at: 2, line: 'a', chord: 'k1' }, { at: 6, chord: 'k2' }, { at: 10, line: 'b' }];
    const song = tapped([words('a'), words('b')], timing(list, 20));
    expect(lightAt(song, 1)).toEqual({ bar: -1, chord: null });
    expect(lightAt(song, 3)).toEqual({ bar: -1, chord: 'k1' });
    expect(lightAt(song, 7)).toEqual({ bar: -1, chord: 'k2' });
    expectPlayed(song, [['a', 2, 10], ['b', 10, 20]]);
  });

  test('"The app never guesses its time": no tap, no light', () => {
    const song = tapped([words('a'), words('b')], timing(taps(['a', 0], ['b', 10]), 20));
    expect(lightAt(song, 5)).toEqual({ bar: -1, chord: null });
  });
});
