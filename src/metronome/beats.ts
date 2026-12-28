// When the beats of a metronome are, and how fast someone taps. See "Metronome" in PLAN.md.
import { passAt, type Timeline } from '@/practice/timeline';
import type { TimeSignature } from '@/song/schema';

export const MIN_BPM = 20;
export const MAX_BPM = 400;
/** Taps that count for the BPM. */
const MOST_TAPS = 8;
const FEWEST_TAPS = 3;
/** A longer pause, in milliseconds, begins a new count. */
const LONGEST_PAUSE = 3000;

/** A beat with its time in seconds, its number in the bar from 0, and the number of beats that the bar has. */
export type Beat = { at: number; beat: number; of: number };

/** Gives the beats from one time up to another, which isn't included. */
export type Beats = (from: number, to: number) => Beat[];

export type Speed = {
  bpm: number;
  timeSignature: TimeSignature;
  /** How much longer everything takes. Above 1 is slower. */
  pace?: number;
};

const within = (bpm: number) => Math.max(MIN_BPM, Math.min(MAX_BPM, bpm));

/** The BPM counts quarter notes. */
export const beatSeconds = ({ bpm, timeSignature: { unit }, pace = 1 }: Speed) => ((60 / bpm) * 4 * pace) / unit;

/** Beats that never change their speed. The first one of a bar is at `start`. */
export function steadyBeats(speed: Speed, start = 0): Beats {
  const step = beatSeconds(speed);
  const of = speed.timeSignature.beats;
  return (from, to) => {
    const beats: Beat[] = [];
    // One earlier, because a division can come out a little too high.
    for (let i = Math.max(0, Math.floor((from - start) / step) - 1); ; i++) {
      const at = start + i * step;
      if (at >= to) return beats;
      if (at >= from) beats.push({ at, beat: i % of, of });
    }
  };
}

/** The start that lets steady beats go on at another speed from the same point of the current beat. */
export const newStart = (start: number, now: number, before: Speed, after: Speed) => now - ((now - start) * beatSeconds(after)) / beatSeconds(before);

/** The beats of the bars of a song. `counts` has the number of beats in a bar, for each line on the page. */
export function barBeats({ passes }: Pick<Timeline, 'passes'>, counts: readonly number[]): Beats {
  return (from, to) => {
    const beats: Beat[] = [];
    for (let i = Math.max(0, passAt(passes, from) - 1); i < passes.length; i++) {
      const pass = passes[i];
      if (!pass || pass.start >= to) break;
      const { start, end, bars, stop } = pass;
      const of = counts[stop] ?? 0;
      const total = bars.length * of;
      for (let k = 0; k < total; k++) {
        const at = start + ((end - start) * k) / total;
        if (at >= from && at < to) beats.push({ at, beat: k % of, of });
      }
    }
    return beats;
  };
}

/** Adds a tap to the ones that count. All times are in milliseconds. */
export function addTap(taps: readonly number[], at: number): number[] {
  const last = taps.at(-1);
  return last === undefined || at - last > LONGEST_PAUSE ? [at] : [...taps, at].slice(-MOST_TAPS);
}

/** The BPM of taps on quarter notes, or null while there are too few. */
export function tappedBpm(taps: readonly number[]): number | null {
  const [first] = taps;
  const last = taps.at(-1);
  if (taps.length < FEWEST_TAPS || first === undefined || last === undefined) return null;
  return Math.round(within((60_000 * (taps.length - 1)) / (last - first)));
}

/** Goes down or up to a whole number, one or more steps away. */
export const stepBpm = (bpm: number, by: number) => within((by < 0 ? Math.ceil(bpm) : Math.floor(bpm)) + by);
