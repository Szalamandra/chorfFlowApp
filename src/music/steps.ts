// The time steps of a touch grid. See "Timing" and "Guitar tabs: entering notes" in PLAN.md.
import { TICKS_PER_QUARTER } from '@/song/schema';

/** A step of 1/4, 1/8 or 1/16. */
export type StepSize = 4 | 8 | 16;

const WHOLE = TICKS_PER_QUARTER * 4;

export const stepTicks = (step: StepSize) => WHOLE / step;

/** Where the steps of a bar start. The last one is shorter when the bar doesn't divide evenly. */
export function stepStarts(barLength: number, step: StepSize): number[] {
  return Array.from({ length: Math.ceil(barLength / stepTicks(step)) }, (_, i) => i * stepTicks(step));
}

/** The next higher or lower multiple of the step. Never less than one step, unless it already is. */
export function stepDuration(ticks: number, step: StepSize, direction: -1 | 1): number {
  const size = stepTicks(step);
  if (direction > 0) return (Math.floor(ticks / size) + 1) * size;
  return ticks <= size ? ticks : (Math.ceil(ticks / size) - 1) * size;
}

/** A length as a part of a whole note, such as 1/8, 3/16 or 1. */
export function durationName(ticks: number): string {
  let [a, b] = [ticks, WHOLE];
  while (b > 0) [a, b] = [b, a % b];
  return WHOLE === a ? String(ticks / a) : `${ticks / a}/${WHOLE / a}`;
}

/** The time that a tap at `tick` chooses: the nearest note that starts in this step, or else the start of the step. */
export function tappedTick(notes: readonly { tick: number }[], tick: number, step: StepSize): number {
  const size = stepTicks(step);
  const start = Math.floor(tick / size) * size;
  const [nearest] = notes
    .filter((note) => note.tick >= start && note.tick < start + size)
    .sort((a, b) => Math.abs(a.tick - tick) - Math.abs(b.tick - tick));
  return nearest?.tick ?? start;
}
