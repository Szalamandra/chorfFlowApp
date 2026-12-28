// Written from "Metronome" and the estimated lengths of "Practice" in PLAN.md.
import {
  addTap,
  barBeats,
  beatSeconds,
  newStart,
  stepBpm,
  steadyBeats,
  tappedBpm,
  type Beat,
  type Beats,
  type Speed,
} from '@/metronome/beats';
import type { Pass } from '@/practice/timeline';
import type { TimeSignature } from '@/song/schema';

const sig = (beats: number, unit: TimeSignature['unit']): TimeSignature => ({ beats, unit });
const speed = (bpm: number, beats = 4, unit: TimeSignature['unit'] = 4, pace?: number): Speed => ({
  bpm,
  timeSignature: sig(beats, unit),
  ...(pace === undefined ? {} : { pace }),
});

function expectBeats(got: Beat[], expected: readonly (readonly [at: number, beat: number, of: number])[]) {
  expect(got.map((b) => [b.beat, b.of])).toEqual(expected.map(([, beat, of]) => [beat, of]));
  got.forEach((b, i) => expect(b.at).toBeCloseTo(expected[i]![0], 6));
}

/** `count` beats, `each` seconds apart, in bars of `of`, the first one number `first` in its bar. */
const run = (from: number, each: number, count: number, of: number, first = 0) =>
  Array.from({ length: count }, (_, i) => [from + i * each, (first + i) % of, of] as const);

/** Asks for windows that follow each other, each beginning exactly where the one before ended. */
function inWindows(beats: Beats, from: number, to: number, size: number): Beat[] {
  const all: Beat[] = [];
  for (let i = 0; from + i * size < to; i++) all.push(...beats(from + i * size, Math.min(to, from + (i + 1) * size)));
  return all;
}

describe('beatSeconds: "The BPM counts quarter notes", "each beat is as long as the lower number says"', () => {
  test.each([
    [120, 4, 4, 0.5],
    [90, 3, 4, 2 / 3],
    [120, 6, 8, 0.25],
    [140, 7, 8, 30 / 140],
    [120, 2, 2, 1],
    [60, 1, 4, 1],
    [120, 4, 1, 2],
    [120, 4, 16, 0.125],
    [20, 4, 4, 3],
    [400, 4, 4, 0.15],
    [20, 2, 2, 6],
    [400, 6, 8, 0.075],
  ] as const)('%d BPM in %d/%d', (bpm, beats, unit, seconds) => {
    expect(beatSeconds(speed(bpm, beats, unit))).toBeCloseTo(seconds, 9);
  });

  test('a pace of 1 is the default', () => {
    expect(beatSeconds(speed(97, 4, 4, 1))).toBeCloseTo(beatSeconds(speed(97)), 9);
  });

  test('a pace of 2 is half as fast, and 0.5 is twice as fast', () => {
    expect(beatSeconds(speed(120, 4, 4, 2))).toBeCloseTo(1, 9);
    expect(beatSeconds(speed(120, 4, 4, 0.5))).toBeCloseTo(0.25, 9);
    expect(beatSeconds(speed(120, 6, 8, 1.2))).toBeCloseTo(0.3, 9);
  });
});

describe('steadyBeats: "A bar has as many beats as the upper number of its time signature"', () => {
  test.each([
    [120, 4, 4, 0.5],
    [120, 3, 4, 0.5],
    [120, 6, 8, 0.25],
    [120, 7, 8, 0.25],
    [120, 2, 2, 1],
    [120, 1, 4, 0.5],
    [20, 4, 4, 3],
    [400, 4, 4, 0.15],
  ] as const)('%d BPM in %d/%d, two bars and one beat', (bpm, beats, unit, each) => {
    const count = 2 * beats + 1;
    expectBeats(steadyBeats(speed(bpm, beats, unit))(0, (count - 0.5) * each), run(0, each, count, beats));
  });

  test('pace slower and faster', () => {
    expectBeats(steadyBeats(speed(120, 4, 4, 2))(0, 4.5), run(0, 1, 5, 4));
    expectBeats(steadyBeats(speed(120, 4, 4, 0.5))(0, 1.1), run(0, 0.25, 5, 4));
  });

  test('includes a beat at `from` and leaves out one at `to`', () => {
    expectBeats(steadyBeats(speed(120))(1, 2), [
      [1, 2, 4],
      [1.5, 3, 4],
    ]);
  });

  test('a window of no length, or between two beats, is empty', () => {
    expect(steadyBeats(speed(120))(1, 1)).toEqual([]);
    expect(steadyBeats(speed(120))(1.1, 1.4)).toEqual([]);
  });

  test('a window that starts in the middle of a bar and of a beat', () => {
    expectBeats(steadyBeats(speed(120))(1.2, 3.2), run(1.5, 0.5, 4, 4, 3));
    expectBeats(steadyBeats(speed(120, 7, 8))(1.1, 2.1), run(1.25, 0.25, 4, 7, 5));
  });

  test('the first beat of a bar is at `start`, and there are none before it', () => {
    const beats = steadyBeats(speed(120, 3, 4), 10.2);
    expect(beats(0, 10.2)).toEqual([]);
    expectBeats(beats(0, 12), run(10.2, 0.5, 4, 3));
    expectBeats(beats(11, 12), run(11.2, 0.5, 2, 3, 2));
  });

  test('a negative `start`', () => {
    expectBeats(steadyBeats(speed(120), -0.75)(0, 1.5), run(0.25, 0.5, 3, 4, 2));
    expectBeats(steadyBeats(speed(120), -0.75)(-5, 0), run(-0.75, 0.5, 2, 4));
  });

  test.each([
    [97, 4, 4, 1, 0, 0.025],
    [133, 3, 4, 1, 0, 0.1],
    [133, 7, 8, 1.13, 0.37, 0.05],
    [97, 6, 8, 0.87, 2.6, 0.2],
    [400, 4, 4, 1, 0, 0.025],
    [20, 2, 2, 1, 0, 0.1],
    [120, 1, 4, 1, 0, 0.1],
  ] as const)(
    'windows that follow each other give every beat once: %d BPM %d/%d, pace %d, start %d, windows of %d s',
    (bpm, beats, unit, pace, start, size) => {
      const each = ((60 / bpm) * 4 * pace) / unit;
      const end = start + 200.5 * each;
      const got = inWindows(steadyBeats(speed(bpm, beats, unit, pace), start), 0, end, size);
      expectBeats(got, run(start, each, 201, beats));
    },
  );

  test.each([97, 133])('windows after 30 minutes at %d BPM give every beat once', (bpm) => {
    const each = 60 / bpm;
    const first = Math.ceil(1800 / each);
    const last = Math.floor(1830 / each);
    const got = inWindows(steadyBeats(speed(bpm)), 1800, 1830, 0.025);
    expectBeats(got, run(first * each, each, last - first + 1, 4, first % 4));
  });

  test.each([97, 133])('a window edge exactly on a beat gives it to the later window, at %d BPM', (bpm) => {
    const beats = steadyBeats(speed(bpm));
    for (const edge of beats(1800, 1810)) {
      expect(beats(edge.at - 0.01, edge.at)).toEqual([]);
      expect(beats(edge.at, edge.at + 0.01)).toHaveLength(1);
    }
  });
});

describe('newStart: "it goes on from the same point of the current beat"', () => {
  /** The beat that is running at `now`, and how much of it has passed, from 0 to 1. */
  function pointAt(of: Speed, start: number, now: number) {
    const each = ((60 / of.bpm) * 4 * (of.pace ?? 1)) / of.timeSignature.unit;
    const played = steadyBeats(of, start)(now - 1.5 * each, now + 1e-9);
    const current = played[played.length - 1]!;
    return { beat: current.beat, of: current.of, part: (now - current.at) / each };
  }

  function check(before: Speed, after: Speed, start: number, now: number, beat: number, part: number) {
    const old = pointAt(before, start, now);
    expect(old.beat).toBe(beat);
    expect(old.part).toBeCloseTo(part, 6);
    const next = pointAt(after, newStart(start, now, before, after), now);
    expect(next.beat).toBe(beat);
    expect(next.of).toBe(after.timeSignature.beats);
    expect(next.part).toBeCloseTo(part, 6);
  }

  // At 120 BPM, 1.2 s is 0.4 into the third beat.
  test('faster', () => check(speed(120), speed(180), 0, 1.2, 2, 0.4));
  test('slower', () => check(speed(120), speed(20), 0, 1.2, 2, 0.4));
  test('from 20 to 400 BPM', () => check(speed(20), speed(400), 0, 7.5, 2, 0.5));
  test('a change of pace', () => check(speed(120), speed(120, 4, 4, 1.5), 0, 1.2, 2, 0.4));
  test('back from a pace', () => check(speed(120, 4, 4, 0.5), speed(97), 0, 0.6, 2, 0.4));
  test('from 4/4 to 3/4', () => check(speed(120), speed(120, 3, 4), 0, 1.2, 2, 0.4));
  test('from 4/4 to 6/8', () => check(speed(120), speed(120, 6, 8), 0, 1.2, 2, 0.4));
  test('from 6/8 to 2/2, in the second beat', () => check(speed(120, 6, 8), speed(133, 2, 2), 0, 0.35, 1, 0.4));
  test('from 7/8 to 4/4, with a start that is not 0', () => check(speed(97, 7, 8), speed(133), 5, 5 + (30 / 97) * 3.25, 3, 0.25));
  test('after 30 minutes', () => check(speed(97), speed(133), 0, (60 / 97) * 2910.7, 2, 0.7));

  test('the clicks after the change come at the new speed', () => {
    // 0.4 into the third beat at 120 BPM; at 60 BPM, 0.6 s of this beat are left.
    const start = newStart(0, 1.2, speed(120), speed(60));
    expectBeats(steadyBeats(speed(60), start)(1.2, 4), [
      [1.8, 3, 4],
      [2.8, 0, 4],
      [3.8, 1, 4],
    ]);
  });

  test('a beat that the new bar does not have still goes on from the same point', () => {
    // 0.4 into the fourth beat of 4/4, then 2/4. Which beat of the bar follows has no written rule.
    const start = newStart(0, 1.7, speed(120), speed(60, 2, 4));
    expect(pointAt(speed(60, 2, 4), start, 1.7).part).toBeCloseTo(0.4, 6);
  });

  test('no change of speed keeps the clicks where they are', () => {
    const start = newStart(3, 10.2, speed(97), speed(97));
    const got = steadyBeats(speed(97), start)(10.2, 15);
    const expected = steadyBeats(speed(97), 3)(10.2, 15);
    expectBeats(got, expected.map((b) => [b.at, b.beat, b.of] as const));
  });
});

describe('barBeats: "it follows these bars exactly, each with its own time signature"', () => {
  const pass = (stop: number, start: number, end: number, bars: number): Pass => ({
    id: `line${stop}`,
    stop,
    start,
    end,
    top: 0,
    bottom: 0,
    from: 0,
    repeat: -1,
    bars: Array.from({ length: bars }, (_, i) => i),
    chords: [],
  });

  test('one line of two bars in 4/4', () => {
    expectBeats(barBeats({ passes: [pass(0, 0, 4, 2)] }, [4])(0, 10), run(0, 0.5, 8, 4));
  });

  test('several lines with different time signatures', () => {
    // 4/4, 3/4, 6/8 at 120 BPM, then 7/8, 2/2 and 1/4.
    const passes = [
      pass(0, 0, 4, 2),
      pass(1, 4, 5.5, 1),
      pass(2, 5.5, 8.5, 2),
      pass(3, 8.5, 10.25, 1),
      pass(4, 10.25, 12.25, 1),
      pass(5, 12.25, 13.25, 2),
    ];
    expectBeats(barBeats({ passes }, [4, 3, 6, 7, 2, 1])(0, 100), [
      ...run(0, 0.5, 8, 4),
      ...run(4, 0.5, 3, 3),
      ...run(5.5, 0.25, 12, 6),
      ...run(8.5, 0.25, 7, 7),
      ...run(10.25, 1, 2, 2),
      ...run(12.25, 0.5, 2, 1),
    ]);
  });

  test('a line without bars has no clicks', () => {
    const passes = [pass(0, 0, 6, 0), pass(1, 6, 8, 1), pass(2, 8, 14, 0), pass(3, 14, 16, 1)];
    const beats = barBeats({ passes }, [0, 4, 0, 4]);
    expectBeats(beats(0, 20), [...run(6, 0.5, 4, 4), ...run(14, 0.5, 4, 4)]);
    expect(beats(0, 6)).toEqual([]);
    expect(beats(8, 14)).toEqual([]);
  });

  test('a line that is played twice', () => {
    const passes = [pass(0, 0, 2, 1), pass(1, 2, 3.5, 1), pass(0, 3.5, 5.5, 1)];
    expectBeats(barBeats({ passes }, [4, 3])(0, 10), [...run(0, 0.5, 4, 4), ...run(2, 0.5, 3, 3), ...run(3.5, 0.5, 4, 4)]);
  });

  test('"also when the song is faster or slower than its BPM": slower and faster passes', () => {
    expectBeats(barBeats({ passes: [pass(0, 0, 6, 2)] }, [4])(0, 10), run(0, 0.75, 8, 4));
    expectBeats(barBeats({ passes: [pass(0, 0, 1.4, 1), pass(1, 1.4, 2.3, 1)] }, [4, 3])(0, 10), [
      ...run(0, 0.35, 4, 4),
      ...run(1.4, 0.3, 3, 3),
    ]);
  });

  test('a first line that does not start at 0', () => {
    const beats = barBeats({ passes: [pass(0, 3, 5, 1)] }, [4]);
    expect(beats(0, 3)).toEqual([]);
    expectBeats(beats(0, 10), run(3, 0.5, 4, 4));
  });

  test('includes `from` and leaves out `to`, in the middle of a bar and of a beat', () => {
    const beats = barBeats({ passes: [pass(0, 0, 4, 2)] }, [4]);
    expectBeats(beats(1, 2), run(1, 0.5, 2, 4, 2));
    expectBeats(beats(1.2, 2.7), run(1.5, 0.5, 3, 4, 3));
    expect(beats(1.1, 1.4)).toEqual([]);
  });

  test('nothing at or after the end', () => {
    const beats = barBeats({ passes: [pass(0, 0, 2, 1)] }, [4]);
    expect(beats(2, 100)).toEqual([]);
    expect(beats(1.6, 2.5)).toEqual([]);
  });

  test('no passes, no clicks', () => {
    expect(barBeats({ passes: [] }, [])(0, 100)).toEqual([]);
  });

  test.each([0.025, 0.1, 0.37])('windows of %d s give every beat once, also after 30 minutes', (size) => {
    // Bars of 4/4 at 97 BPM, 3/4 at 133 BPM, words, and 7/8 at 133 BPM, from 30 minutes on.
    const a = 240 / 97;
    const b = 180 / 133;
    const c = 210 / 133;
    const s0 = 1800;
    const s1 = s0 + 4 * a;
    const s2 = s1 + 3 * b;
    const s3 = s2 + 5;
    const passes = [pass(0, s0, s1, 4), pass(1, s1, s2, 3), pass(2, s2, s3, 0), pass(3, s3, s3 + 2 * c, 2)];
    const got = inWindows(barBeats({ passes }, [4, 3, 0, 7]), 1799, s3 + 2 * c + 1, size);
    expectBeats(got, [...run(s0, a / 4, 16, 4), ...run(s1, b / 3, 9, 3), ...run(s3, c / 7, 14, 7)]);
  });
});

/** The taps that count after tapping at all these times, in milliseconds. */
const tap = (...times: number[]) => times.reduce<number[]>((taps, at) => addTap(taps, at), []);
/** `count` taps, `gap` milliseconds apart. */
const evenly = (count: number, gap: number, from = 0) => Array.from({ length: count }, (_, i) => from + i * gap);

describe('addTap: "only the last eight count", "After a pause of more than three seconds"', () => {
  test('the first tap', () => expect(addTap([], 5000)).toEqual([5000]));
  test('further taps are added', () => expect(tap(1000, 1500, 2100)).toEqual([1000, 1500, 2100]));
  test('eight taps all count', () => expect(tap(...evenly(8, 500))).toEqual(evenly(8, 500)));
  test('a ninth tap drops the first', () => expect(tap(...evenly(9, 500))).toEqual(evenly(8, 500, 500)));
  test('only the last eight of twenty', () => expect(tap(...evenly(20, 500))).toEqual(evenly(8, 500, 6000)));
  test('a pause of exactly 3 seconds goes on', () => expect(tap(0, 500, 3500)).toEqual([0, 500, 3500]));
  test('a longer pause begins a new count', () => expect(tap(0, 500, 3501)).toEqual([3501]));
  test('counting goes on after a new beginning', () => expect(tap(0, 500, 9000, 9400)).toEqual([9000, 9400]));

  test('does not change the list it is given', () => {
    const taps = Object.freeze(evenly(8, 500));
    expect(addTap(taps, 4000)).toEqual(evenly(8, 500, 500));
    expect(taps).toEqual(evenly(8, 500));
  });
});

describe('tappedBpm: "the average speed from the first to the last tap, rounded"', () => {
  test.each([[[]], [[0]], [[0, 500]]])('"needs at least three taps": %j', (taps) => {
    expect(tappedBpm(taps)).toBeNull();
  });

  test('three even taps', () => expect(tappedBpm([0, 500, 1000])).toBe(120));
  test('large time stamps', () => expect(tappedBpm(evenly(4, 500, 1_790_000_000_000))).toBe(120));
  test('uneven taps count only from the first to the last', () => {
    expect(tappedBpm([0, 100, 1000])).toBe(120);
    expect(tappedBpm([0, 400, 1100])).toBe(109); // 109.09
    expect(tappedBpm([0, 300, 900])).toBe(133); // 133.33
  });
  test('rounds up from a half', () => expect(tappedBpm([0, 500, 1000, 1600])).toBe(113)); // 112.5
  test('more than eight taps: the first ones no longer matter', () => {
    expect(tappedBpm(tap(0, 2000, ...evenly(8, 500, 4000)))).toBe(120);
  });
  test('after a pause, three new taps are needed', () => {
    expect(tappedBpm(tap(0, 500, 1000, 5000, 5400))).toBeNull();
    expect(tappedBpm(tap(0, 500, 1000, 5000, 5400, 5800))).toBe(150);
  });
  test('pauses of exactly 3 seconds give 20', () => expect(tappedBpm(tap(0, 3000, 6000))).toBe(20));
  test('"never below 20"', () => expect(tappedBpm([0, 5000, 10000])).toBe(20));
  test('"never ... above 400"', () => {
    expect(tappedBpm([0, 10, 20])).toBe(400);
    expect(tappedBpm([0, 150, 300])).toBe(400);
    expect(tappedBpm([0, 151, 302])).toBe(397); // 397.35
  });
});

describe('stepBpm: "−1 and +1 lead to the next whole number, and −5 and +5 go four further"', () => {
  test.each([
    [120, 1, 121],
    [120, -1, 119],
    [120, 5, 125],
    [120, -5, 115],
    [97.5, 1, 98],
    [97.5, -1, 97],
    [97.5, 5, 102],
    [97.5, -5, 93],
    [97.01, 1, 98],
    [97.99, -1, 97],
    [97.99, 1, 98],
    [97.01, -1, 97],
  ])('%d and %d gives %d', (bpm, by, result) => {
    expect(stepBpm(bpm, by)).toBe(result);
  });

  test.each([
    [400, 1, 400],
    [400, 5, 400],
    [399, 1, 400],
    [398, 5, 400],
    [399.5, 1, 400],
    [397.5, 5, 400],
    [400, -1, 399],
    [20, -1, 20],
    [20, -5, 20],
    [21, -1, 20],
    [23, -5, 20],
    [20.5, -1, 20],
    [24.5, -5, 20],
    [20, 1, 21],
  ])('"They stop at 20 and 400": %d and %d gives %d', (bpm, by, result) => {
    expect(stepBpm(bpm, by)).toBe(result);
  });
});
