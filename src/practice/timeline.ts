// When each line of a song is played, and where the text is at that time. See "Practice" in PLAN.md.
// There is one way of playing for every song: a list of passes. A line that is played twice has two of them.
import { lineAt, tappedLine, type LineBox } from './scroll';

/** What the page shows as one line. A guitar tab, piano notes and a chart have one for each row of bars. */
export type Stop = {
  id: string;
  /** The lines of the song that it shows. Rows of the same part all have the ID of that part. */
  lines: readonly string[];
  /** Its estimated length in seconds. */
  weight: number;
  /** The left end of each bar on the page. Empty for words. */
  bars: readonly number[];
  /** The chords of a chart, with their place in the row from 0 to 1. */
  chords: readonly { id: string; at: number }[];
};

/** A line that begins, a chord above its words, or both at once. */
export type Tap = { at: number; line?: string | undefined; chord?: string | undefined };

/** What came out of tapping along, in seconds from the start of the song. */
export type Timing = {
  taps: Tap[];
  end: number;
  /** Lines that were on the page, but are not played. */
  skipped: string[];
  /** The times are those of the song's recording. */
  recorded?: true | undefined;
};

/** A line on the page with its time, before the song is made faster or slower. */
export type Share = { stop: number; from: number; to: number; chords: { id: string; at: number }[] };

/** The clock of a song: its tapped times, its bars, or the height of the page. */
export type Clock = 'taps' | 'bars' | 'height';

export type Pass = {
  id: string;
  /** The number of the line on the page. */
  stop: number;
  start: number;
  end: number;
  /** Where it is on the page. It reaches to the next line when that is played next. */
  top: number;
  bottom: number;
  /** When it begins by the clock of the song. */
  from: number;
  /** The number of the repeat that it belongs to, or -1. */
  repeat: number;
  /** The left end of each bar. */
  bars: readonly number[];
  chords: readonly { id: string; start: number }[];
};

export type Timeline = {
  clock: Clock;
  lines: readonly LineBox[];
  passes: readonly Pass[];
  /** How long the song takes, in seconds. */
  length: number;
  /** Seconds of playing for each second of the clock. */
  scale: number;
};

export const NO_TIMELINE: Timeline = { clock: 'height', lines: [], passes: [], length: 0, scale: 1 };

/** Divides the time from `from` to `to` in the proportion of the estimated lengths. */
function divide(stops: readonly Stop[], group: readonly number[], from: number, to: number): Share[] {
  const weightOf = (index: number) => stops[index]?.weight ?? 0;
  const total = group.reduce((sum, index) => sum + weightOf(index), 0);
  let passed = 0;
  return group.map((stop) => {
    const start = from + ((to - from) * passed) / (total || 1);
    passed += weightOf(stop);
    const end = passed >= total ? to : from + ((to - from) * passed) / total;
    const chords = (stops[stop]?.chords ?? []).map(({ id, at }) => ({ id, at: start + (end - start) * at }));
    return { stop, from: start, to: end, chords };
  });
}

/** The times of the lines on the page. `order` has the ID of every line of the song, hidden ones too, from top to bottom. */
export function tappedShares(stops: readonly Stop[], order: readonly string[], { taps, end, skipped }: Timing): Share[] {
  const begins = taps.filter((tap): tap is Tap & { line: string } => tap.line !== undefined);
  const tapped = new Set(begins.map(({ line }) => line));
  const left = new Set(skipped.filter((line) => !tapped.has(line)));
  // The nearest tapped line at or above each line.
  const above = new Map<string, string | null>();
  let nearest: string | null = null;
  for (const line of order) {
    if (tapped.has(line)) nearest = line;
    above.set(line, nearest);
  }

  const groups = new Map<string | null, number[]>();
  stops.forEach(({ lines }, i) => {
    if (lines.every((line) => left.has(line))) return;
    const line = lines.find((id) => tapped.has(id)) ?? lines[0] ?? '';
    const owner = above.get(line) ?? null;
    groups.set(owner, [...(groups.get(owner) ?? []), i]);
  });

  const shares = divide(stops, groups.get(null) ?? [], 0, begins[0]?.at ?? end);
  begins.forEach(({ line, at }, i) => {
    const to = begins[i + 1]?.at ?? end;
    const own = divide(stops, groups.get(line) ?? [], at, to);
    const [first] = own;
    const last = shares.at(-1);
    if (!first && last) last.to = to;
    if (first && stops[first.stop]?.lines.includes(line))
      first.chords.push(...taps.flatMap((tap) => (tap.chord !== undefined && tap.at >= at && tap.at < first.to ? [{ id: tap.chord, at: tap.at }] : [])));
    shares.push(...own);
  });
  return shares;
}

/** The times of a song that shows nothing but bars: each has its real duration. */
export function barShares(stops: readonly Stop[]): Share[] {
  const total = stops.reduce((sum, { weight }) => sum + weight, 0);
  return divide(stops, stops.map((_, i) => i), 0, total);
}

/** Every line takes as long as it is high, so that the text moves evenly. */
export function evenShares(lines: readonly LineBox[]): Share[] {
  const start = lines[0]?.top ?? 0;
  return lines.map(({ top, bottom }, stop) => ({ stop, from: top - start, to: (lines[stop + 1]?.top ?? bottom) - start, chords: [] }));
}

/** The number of the repeat that each share belongs to, or -1. */
function repeatsOf(shares: readonly Share[]): number[] {
  let lowest = -1;
  let count = 0;
  let inside = false;
  return shares.map(({ stop }) => {
    if (stop > lowest) {
      inside = false;
      lowest = stop;
      return -1;
    }
    if (!inside) count += 1;
    inside = true;
    return count - 1;
  });
}

export const hasRepeats = (shares: readonly Share[]) => repeatsOf(shares).some((repeat) => repeat >= 0);

const played = (shares: readonly Share[], repeats: boolean) => {
  const numbers = repeatsOf(shares);
  return shares.flatMap((share, i) => {
    const repeat = numbers[i] ?? -1;
    return repeats || repeat < 0 ? [{ ...share, repeat }] : [];
  });
};

/** How long the shares take, before the song is made faster or slower. */
export function sharedTime(shares: readonly Share[], repeats: boolean): number {
  const kept = played(shares, repeats);
  return kept.reduce((sum, { from, to }) => sum + to - from, kept[0]?.from ?? 0);
}

type Options = {
  clock: Clock;
  shares: readonly Share[];
  stops: readonly Stop[];
  /** Where the lines are on the page. */
  lines: readonly LineBox[];
  /** How long the song takes, in seconds. */
  length: number;
  /** The text goes back for repeats. */
  repeats: boolean;
};

export function buildTimeline({ clock, shares, stops, lines, length, repeats }: Options): Timeline {
  const kept = played(shares, repeats);
  const natural = sharedTime(shares, repeats);
  const scale = natural > 0 ? length / natural : 1;
  let start = (kept[0]?.from ?? 0) * scale;
  const passes = kept.flatMap(({ stop, from, to, repeat, chords }, i): Pass[] => {
    const box = lines[stop];
    if (!box) return [];
    const begin = start;
    start += (to - from) * scale;
    const next = kept[i + 1]?.stop === stop + 1 ? lines[stop + 1] : undefined;
    return [
      {
        id: box.id,
        stop,
        start: begin,
        end: start,
        top: box.top,
        bottom: next?.top ?? box.bottom,
        from,
        repeat,
        bars: stops[stop]?.bars ?? [],
        chords: chords.map(({ id, at }) => ({ id, start: begin + (at - from) * scale })),
      },
    ];
  });
  return { clock, lines, passes, length, scale };
}

// The functions below also run on the thread that moves the text, so each is marked as a worklet.

const between = (value: number, low: number, high: number) => {
  'worklet';
  return Math.max(low, Math.min(high, value));
};

/** The number of the pass at `time`, or -1 when there are none. Before the first one begins, it is the first. */
export function passAt(passes: readonly Pass[], time: number): number {
  'worklet';
  let low = 0;
  let high = passes.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((passes[middle]?.start ?? 0) <= time) low = middle;
    else high = middle - 1;
  }
  return high < 0 ? -1 : low;
}

const partOf = ({ start, end }: Pass, time: number) => {
  'worklet';
  return end > start ? between((time - start) / (end - start), 0, 1) : 0;
};

/** The point of the page that is at the guide. */
export function placeAt({ passes }: Timeline, time: number): number {
  'worklet';
  const pass = passes[passAt(passes, time)];
  return pass ? pass.top + partOf(pass, time) * (pass.bottom - pass.top) : 0;
}

/** The text has to go to another place between these two times, because it doesn't simply move on. */
export function leaps({ passes }: Timeline, before: number, after: number): boolean {
  'worklet';
  const to = passAt(passes, after);
  for (let i = passAt(passes, before); i < to; i++) if (passes[i]?.bottom !== passes[i + 1]?.top) return true;
  return false;
}

/** The pass of a line whose time is nearest to `near`, or -1. */
function nearestPass(passes: readonly Pass[], stop: number, near: number): number {
  'worklet';
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    if (!pass || pass.stop !== stop) continue;
    const away = Math.max(pass.start - near, near - pass.end, 0);
    if (away < least) [best, least] = [i, away];
  }
  return best;
}

/** The pass to go to for a line. For one that isn't played, it is that of the next line that is, or else of the last one before it. */
function passFor({ passes, lines }: Timeline, stop: number, near: number): Pass | undefined {
  'worklet';
  for (let i = stop; i < lines.length; i++) {
    const found = nearestPass(passes, i, near);
    if (found >= 0) return passes[found];
  }
  for (let i = stop - 1; i >= 0; i--) {
    const found = nearestPass(passes, i, near);
    if (found >= 0) return passes[found];
  }
  return undefined;
}

/** The time when the point `y` of the page is at the guide. When there is more than one, the one nearest to `near`. */
export function timeAt(timeline: Timeline, y: number, near: number): number {
  'worklet';
  const { lines } = timeline;
  const stop = lineAt(lines, y);
  if (stop < 0 || y < (lines[0]?.top ?? 0)) return 0;
  const pass = passFor(timeline, stop, near);
  if (!pass) return 0;
  if (pass.stop !== stop) return pass.start;
  const part = pass.bottom > pass.top ? between((y - pass.top) / (pass.bottom - pass.top), 0, 1) : 0;
  return pass.start + part * (pass.end - pass.start);
}

/** Where a tap on the page leads. */
export function tapTime(timeline: Timeline, x: number, y: number, near: number): number {
  'worklet';
  const { clock, lines } = timeline;
  const stop = tappedLine(lines, y);
  const line = lines[stop];
  if (!line) return 0;
  const inside = y >= line.top && y < line.bottom;
  if (clock === 'height') return timeAt(timeline, inside ? y : line.top, near);
  const pass = passFor(timeline, stop, near);
  if (!pass) return 0;
  let bar = 0;
  if (inside && pass.stop === stop) for (let i = 1; i < pass.bars.length; i++) if ((pass.bars[i] ?? 0) <= x) bar = i;
  return pass.start + ((pass.end - pass.start) * bar) / Math.max(1, pass.bars.length);
}

/** The same moment by the clock of the song: in a song with a recording, its place there. */
export function clockAt({ passes, scale }: Timeline, time: number): number {
  'worklet';
  const pass = passes[passAt(passes, time)];
  if (!pass) return 0;
  return time < pass.start ? time / scale : pass.from + (time - pass.start) / scale;
}

/** The time in `after` that shows what `before` shows at `time`. */
export function sameTime(before: Timeline, after: Timeline, time: number): number {
  'worklet';
  // The start stays the start, also when there is an intro now.
  if (time <= 0) return 0;
  const from = passAt(before.passes, time);
  const old = before.passes[from];
  const first = after.passes[0];
  if (!old || !first) return 0;

  if (before.clock === after.clock && before.clock !== 'height') {
    const clock = clockAt(before, time);
    if (clock < first.from) return clock * after.scale;
    let index = 0;
    while ((after.passes[index + 1]?.from ?? Infinity) <= clock) index += 1;
    const pass = after.passes[index] ?? first;
    // A time inside a repeat that isn't played any more leads to its end.
    return Math.min(pass.start + (clock - pass.from) * after.scale, pass.end);
  }

  for (let i = from; i >= 0; i--) {
    const id = before.passes[i]?.id;
    const now = after.passes.find((pass) => pass.id === id);
    if (now) return i < from ? now.start : now.start + partOf(old, time) * (now.end - now.start);
  }
  return first.start;
}

/** The repeat that can be skipped at `time`: the one that is playing, or the one that comes after this line. Otherwise -1. */
export function repeatAt({ passes }: Timeline, time: number): number {
  'worklet';
  const index = passAt(passes, time);
  const now = passes[index]?.repeat ?? -1;
  return now >= 0 ? now : (passes[index + 1]?.repeat ?? -1);
}

/** When a repeat begins, and when it is over. */
export function repeatTimes({ passes }: Timeline, repeat: number): { start: number; end: number } {
  'worklet';
  let start = 0;
  let end = 0;
  let found = false;
  for (const pass of passes) {
    if (pass.repeat !== repeat) continue;
    if (!found) start = pass.start;
    found = true;
    end = pass.end;
  }
  return { start, end };
}

/** The bar of the current line, or -1, and the chord that started last. */
export function lightAt({ passes }: Timeline, time: number): { bar: number; chord: string | null } {
  'worklet';
  const pass = passes[passAt(passes, time)];
  if (!pass || time < pass.start) return { bar: -1, chord: null };
  const count = pass.bars.length;
  // A little early, so that rounding never lights the bar before.
  const now = time + 1e-6;
  const bar = count > 0 ? Math.min(count - 1, Math.floor(partOf(pass, now) * count)) : -1;
  const since = count > 0 ? pass.start + ((pass.end - pass.start) * bar) / count : pass.start;
  let chord: string | null = null;
  for (const { id, start } of pass.chords) if (start <= now && start >= since - 1e-6) chord = id;
  return { bar, chord };
}
