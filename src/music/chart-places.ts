// The places for chords in a bar. See "Chord charts: entering chords" in PLAN.md.
import { ticksPerMeasure, type TimeSignature } from '@/song/schema';

const ticksPerBeat = (timeSignature: TimeSignature) => ticksPerMeasure(timeSignature) / timeSignature.beats;

/** When a chord can start: on every beat, and halfway between them unless the beats are short. */
export function chartPlaces(timeSignature: TimeSignature): number[] {
  const step = ticksPerBeat(timeSignature) / (timeSignature.unit < 8 ? 2 : 1);
  return Array.from({ length: Math.round(ticksPerMeasure(timeSignature) / step) }, (_, i) => i * step);
}

export const isOnBeat = (tick: number, timeSignature: TimeSignature) => tick % ticksPerBeat(timeSignature) === 0;

/** Names a time by its beat, such as "1" or "4½". */
export function beatName(tick: number, timeSignature: TimeSignature): string {
  const beats = tick / ticksPerBeat(timeSignature);
  return `${Math.floor(beats) + 1}${isOnBeat(tick, timeSignature) ? '' : '½'}`;
}
