import { createCompanion } from '@/practice/recording';
import { buildTimeline, clockAt, sharedTime, tappedShares, type Stop } from '@/practice/timeline';

const stop = (id: string): Stop => ({ id, lines: [id], weight: 6, bars: [], chords: [] });
/** Four lines, sung as a b c, b again, and d. The song begins after 4 seconds. */
const taps = [['a', 4], ['b', 10], ['c', 16], ['b', 20], ['d', 26]].map(([line, at]) => ({ line: line as string, at: at as number }));
function song({ repeats = true, pace = 1 } = {}) {
  const stops = ['a', 'b', 'c', 'd'].map(stop);
  const shares = tappedShares(stops, ['a', 'b', 'c', 'd'], { taps, end: 32, skipped: [] });
  return buildTimeline({ clock: 'taps', shares, stops, lines: stops.map(({ id }, i) => ({ id, top: 40 * i, bottom: 40 * i + 40 })), length: sharedTime(shares, repeats) * pace, repeats });
}

test('the place in the recording', () => {
  const slow = song({ pace: 2 });
  expect([0, 4, 8, 20, 40, 64].map((time) => clockAt(slow, time))).toEqual([0, 2, 4, 10, 20, 32]);
  const once = song({ repeats: false });
  expect([4, 10, 19, 21].map((time) => clockAt(once, time))).toEqual([4, 10, 19, 27]);
});

/** The page and a phone's player, in steps of 16 ms. The player begins to sound a little after it was told to. */
function practice(options: Parameters<typeof song>[0] = {}, { startsAfter = 0.12, opensAfter = 0 } = {}) {
  const timeline = song(options);
  const pace = options.pace ?? 1;
  let [now, time, behind, told, toldAt] = [1000, 0, 0, 0, 0];
  let flowing = false;
  const sound = { place: 0, speed: 1, plays: false, waits: 0 };
  const seeks: number[] = [];
  let end = () => {};
  const companion = createCompanion(
    (onEnd) => {
      end = onEnd;
      return {
        open: async () => 32,
        play: () => (sound.plays = true),
        pause: () => (sound.plays = false),
        seek: (to) => {
          seeks.push(to);
          sound.place = to;
          sound.waits = startsAfter;
        },
        setSpeed: (speed) => (sound.speed = speed),
        position: () => sound.place,
        close: () => {},
      };
    },
    (seconds) => (behind = seconds),
    () => now,
  );
  companion.setTimeline(timeline);
  companion.setPace(pace);
  companion.setWanted(true);
  let opens: Promise<unknown> | undefined;
  const run = async (seconds: number) => {
    for (let passed = 0; passed < seconds; passed += 0.016) {
      now += 16;
      if (!opens && now >= 1000 + opensAfter * 1000) await (opens = companion.open(''));
      if (sound.plays) {
        if (sound.waits > 0) sound.waits -= 0.016;
        else sound.place = Math.min(32, sound.place + 0.016 * sound.speed);
        if (sound.place >= 32) {
          sound.plays = false;
          end();
        }
      }
      if (!flowing) {
        flowing = true;
        [told, toldAt] = [time, now];
        companion.start({ time, at: now });
      } else if (Math.abs(time - told) >= 0.1 || (behind !== 0 && now - toldAt >= 100)) {
        [told, toldAt] = [time, now];
        companion.move({ time, at: now });
      }
      const late = Math.max(-0.016, Math.min(0.016, behind));
      behind -= late;
      time = Math.min(timeline.length, time + 0.016 + late);
    }
  };
  return {
    run,
    sound,
    seeks,
    companion,
    /** How far the words are ahead of the sound, in seconds of the recording. */
    apart: () => clockAt(timeline, time) - sound.place,
    time: () => time,
    jump: (to: number) => (time = to),
    tap: (to: number) => {
      time = to;
      flowing = false;
    },
    timeline,
  };
}

test('the text waits until the recording sounds, and stays with it', async () => {
  const page = practice();
  await page.run(1);
  for (let i = 0; i < 20; i++) {
    await page.run(1);
    expect(Math.abs(page.apart())).toBeLessThan(0.08);
  }
  expect(page.seeks).toEqual([0]);
});

test('the text waits for a recording that opens late', async () => {
  const page = practice({}, { opensAfter: 1.5 });
  await page.run(1.4);
  expect(page.time()).toBeLessThan(0.3);
  await page.run(3);
  expect(Math.abs(page.apart())).toBeLessThan(0.08);
});

test.each([0.7, 1.6])('the recording plays at the speed of the song, %s times as long', async (pace) => {
  const page = practice({ pace });
  await page.run(8);
  expect(page.sound.speed).toBeCloseTo(1 / pace);
  expect(Math.abs(page.apart())).toBeLessThan(0.1);
});

test('a tap on a line and a skipped repeat move the recording', async () => {
  const page = practice();
  await page.run(5);
  page.tap(16);
  await page.run(2);
  expect(page.seeks.at(-1)).toBe(16);
  expect(Math.abs(page.apart())).toBeLessThan(0.08);
  // From the end of the third line to the last one, without a new start.
  page.jump(26);
  await page.run(2);
  expect(page.seeks).toHaveLength(3);
  expect(page.seeks[2]).toBeCloseTo(26, 0);
  expect(Math.abs(page.apart())).toBeLessThan(0.08);
});

test('repeats that are left out are also left out in the recording', async () => {
  const page = practice({ repeats: false });
  page.tap(18);
  await page.run(4);
  expect(page.seeks).toHaveLength(2);
  expect(page.sound.place).toBeGreaterThan(26);
  expect(Math.abs(page.apart())).toBeLessThan(0.08);
});

test('a recording that stops for a moment is waited for, and not left behind', async () => {
  const page = practice();
  await page.run(3);
  page.sound.waits = 0.8;
  await page.run(3);
  expect(page.seeks).toHaveLength(1);
  expect(Math.abs(page.apart())).toBeLessThan(0.08);
});

test('the text gets to its end, also when the recording ends first', async () => {
  const page = practice();
  page.tap(30);
  await page.run(4);
  expect(page.time()).toBe(page.timeline.length);
});

test('it is silent when the text stops', async () => {
  const page = practice();
  await page.run(2);
  page.companion.setWanted(false);
  expect(page.sound.plays).toBe(false);
  page.companion.move({ time: 3, at: 5000 });
  expect(page.sound.plays).toBe(false);
});

test('a recording that cannot be opened is told', async () => {
  const silent = { play: () => {}, pause: () => {}, seek: () => {}, setSpeed: () => {}, position: () => 0, close: () => {} };
  const companion = createCompanion(() => ({ ...silent, open: () => Promise.reject(new Error('damaged')) }), () => {});
  expect(await companion.open('')).toBe(false);
});
