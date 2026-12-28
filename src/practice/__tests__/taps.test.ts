// Written from "Practice: tapping along" in PLAN.md. `start` is read as the time where a correction begins.
import { expectedStep, finishTaps, keepRest, stepsOf, tapsBefore, tapSteps, type Done } from '@/practice/taps';
import type { Tap, Timing } from '@/practice/timeline';

const line = (id: string, ...chords: [string, number][]) => ({ id, chords: chords.map(([chord, at]) => ({ id: chord, at })) });
const done = (...list: [number, number][]): Done[] => list.map(([step, at]) => ({ step, at }));
const taps = (...list: [string, number][]): Tap[] => list.map(([id, at]) => ({ line: id, at }));
const timing = (list: Tap[], end: number, skipped: string[] = []): Timing => ({ taps: list, end, skipped });

/** Sections [a b], [c d], [e]. */
const SONG = tapSteps([[line('a'), line('b')], [line('c'), line('d')], [line('e')]]);
const ABCD = tapSteps([[line('a'), line('b'), line('c'), line('d')]]);
/** a has a chord at its start and one later, b has one later. */
const CHORDS = tapSteps([[line('a', ['k1', 0], ['k2', 5]), line('b', ['k3', 4])]]);

const result = ({ taps: list, end, skipped }: Timing) => ({ taps: list, end, skipped: [...skipped].sort() });

describe('steps', () => {
  test('one tap for each line, with the number of its section', () => {
    expect(SONG).toEqual([
      { line: 'a', begins: true, section: 0 },
      { line: 'b', begins: true, section: 0 },
      { line: 'c', begins: true, section: 1 },
      { line: 'd', begins: true, section: 1 },
      { line: 'e', begins: true, section: 2 },
    ]);
  });

  test('"A chord at the very start of a line shares the tap of the line"', () => {
    expect(CHORDS).toEqual([
      { line: 'a', chord: 'k1', begins: true, section: 0 },
      { line: 'a', chord: 'k2', begins: false, section: 0 },
      { line: 'b', begins: true, section: 0 },
      { line: 'b', chord: 'k3', begins: false, section: 0 },
    ]);
  });

  test('empty song', () => {
    expect(tapSteps([])).toEqual([]);
    expect(expectedStep([], [])).toBe(0);
  });
});

describe('the expected tap', () => {
  test.each<[string, number[], number]>([
    ['nothing tapped yet', [], 0],
    ['the next line', [0], 1],
    ['the next section, the first time', [0, 1], 2],
    ['the next line inside a section played again', [0, 1, 2, 3, 0], 1],
    ['the end of a section played before: below everything', [0, 1, 2, 3, 0, 1], 4],
    ['the same, right after the first time', [0, 1, 0, 1], 2],
    ['after the last line, the end', [0, 1, 2, 3, 4], 5],
    ['nothing below after a repeated section: the end', [0, 1, 2, 3, 4, 2, 3], 5],
    ['the last line again', [0, 1, 2, 3, 4, 4], 5],
    ['a jump back', [0, 1, 2, 0], 1],
    ['lines passed over', [0, 3], 4],
  ])('%s', (_, tapped, expected) => {
    expect(expectedStep(SONG, tapped)).toBe(expected);
  });

  test('with chords, every chord is expected in turn', () => {
    expect([[], [0], [0, 1], [0, 1, 2], [0, 1, 2, 3]].map((tapped) => expectedStep(CHORDS, tapped))).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('stored times as steps', () => {
  test('lines that are not shown have none', () => {
    expect(stepsOf(SONG, taps(['a', 0], ['gone', 5], ['c', 10], ['a', 20]))).toEqual([0, 2, 0]);
    expect(stepsOf(SONG, [])).toEqual([]);
  });

  test('taps of chords', () => {
    const list: Tap[] = [{ at: 0, line: 'a', chord: 'k1' }, { at: 3, chord: 'k2' }, { at: 6, line: 'b' }, { at: 8, chord: 'k3' }];
    expect(stepsOf(CHORDS, list)).toEqual([0, 1, 2, 3]);
    expect(stepsOf(SONG, list)).toEqual([0, 1]);
  });
});

describe('finishing', () => {
  test('tapped from the beginning', () => {
    const made = finishTaps({ steps: ABCD, old: null, start: 0, done: done([0, 2], [1, 10], [2, 20], [3, 30]) }, 40);
    expect(result(made)).toEqual(timing(taps(['a', 2], ['b', 10], ['c', 20], ['d', 30]), 40));
  });

  test('chords are stored with their taps', () => {
    const made = finishTaps({ steps: CHORDS, old: null, start: 0, done: done([0, 0], [1, 3], [2, 6], [3, 8]) }, 12);
    expect(made.taps).toEqual([{ at: 0, line: 'a', chord: 'k1' }, { at: 3, chord: 'k2' }, { at: 6, line: 'b' }, { at: 8, chord: 'k3' }]);
  });

  test('"Lines that are passed over that way are left out"', () => {
    const made = finishTaps({ steps: ABCD, old: null, start: 0, done: done([0, 0], [2, 10], [3, 20]) }, 30);
    expect(made.skipped).toEqual(['b']);
  });

  test('"unless they are played at another time"', () => {
    const made = finishTaps({ steps: ABCD, old: null, start: 0, done: done([0, 0], [2, 10], [1, 20], [2, 30], [3, 40]) }, 50);
    expect(made.skipped).toEqual([]);
  });

  test('everything below the lowest played line is left out when the song ends', () => {
    const made = finishTaps({ steps: ABCD, old: null, start: 0, done: done([0, 0], [1, 10]) }, 20);
    expect(result(made).skipped).toEqual(['c', 'd']);
  });
});

describe('correcting', () => {
  const old = timing(taps(['a', 0], ['b', 10], ['c', 20], ['d', 30]), 40);

  test('"The times before it stay"', () => {
    expect(tapsBefore(old.taps, 20)).toEqual(taps(['a', 0], ['b', 10]));
    expect(tapsBefore(old.taps, 0)).toEqual([]);
    const made = finishTaps({ steps: ABCD, old, start: 20, done: done([2, 20], [3, 27]) }, 35);
    expect(result(made)).toEqual(timing(taps(['a', 0], ['b', 10], ['c', 20], ['d', 27]), 35));
  });

  test('lines above the start of a correction are not passed over now', () => {
    const before = timing(taps(['a', 0], ['c', 20]), 30);
    const made = finishTaps({ steps: ABCD, old: before, start: 20, done: done([2, 20], [3, 25]) }, 30);
    expect(made.skipped).toEqual([]);
  });

  test('lines skipped before stay skipped', () => {
    const before = timing(taps(['a', 0], ['c', 10], ['d', 20]), 30, ['b']);
    const made = finishTaps({ steps: ABCD, old: before, start: 10, done: done([2, 10], [3, 22]) }, 30);
    expect(made.skipped).toEqual(['b']);
  });

  test('unless they are now played', () => {
    const before = timing(taps(['a', 0], ['c', 10], ['d', 20]), 30, ['b']);
    const made = finishTaps({ steps: ABCD, old: before, start: 10, done: done([1, 10], [2, 16], [3, 22]) }, 30);
    expect(made.skipped).toEqual([]);
  });

  test('lines passed over during a correction are left out', () => {
    const made = finishTaps({ steps: ABCD, old, start: 10, done: done([1, 10], [3, 20]) }, 30);
    expect(made.skipped).toEqual(['c']);
  });

  test.each<[string, [number, number][], number, [number, number, number, number], number]>([
    ['later', [[1, 14]], 10, [0, 14, 24, 34], 44],
    ['earlier', [[2, 18]], 20, [0, 10, 18, 28], 38],
    ['by the last tap only', [[1, 12], [2, 25]], 10, [0, 12, 25, 35], 45],
  ])('"Keep the rest" moves the old times %s', (_, made, start, [a, b, c, d], end) => {
    const kept = keepRest({ steps: ABCD, old, start, done: done(...made) });
    expect(result(kept)).toEqual(timing(taps(['a', a], ['b', b], ['c', c], ['d', d]), end));
  });

  test('"Keep the rest" with a line that is played twice', () => {
    const twice = timing(taps(['a', 0], ['b', 10], ['a', 20], ['b', 30], ['c', 40]), 50, ['d']);
    const kept = keepRest({ steps: ABCD, old: twice, start: 20, done: done([0, 23]) });
    expect(result(kept)).toEqual(timing(taps(['a', 0], ['b', 10], ['a', 23], ['b', 33], ['c', 43]), 53, ['d']));
  });

  test('an empty correction with "Keep the rest" changes nothing', () => {
    const kept = keepRest({ steps: ABCD, old, start: 20, done: [] });
    expect(result(kept)).toEqual(old);
  });
});
