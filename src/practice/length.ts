// How long a song takes to scroll through. See "Practice" in PLAN.md.
import type { TabBlock } from '@/song/schema';

export const MIN_SECONDS = 10;
export const MAX_SECONDS = 60 * 60;

const SECONDS_PER_LINE = 6;
/** For a bar of a tab in a song without a BPM. */
const SECONDS_PER_BAR = 2;
const STEP = 5;

const within = (seconds: number) => Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, seconds));

/** How long the bars of a tab take. The BPM counts quarter notes. */
export function barSeconds({ measures, timeSignature: { beats, unit } }: Pick<TabBlock, 'measures' | 'timeSignature'>, bpm: number | undefined): number {
  return measures.length * (bpm ? (((beats * 4) / unit) * 60) / bpm : SECONDS_PER_BAR);
}

/** A first guess, for a song without a length of its own. */
export function estimateLength(lineCount: number, tabSeconds = 0): number {
  return within(Math.round(lineCount * SECONDS_PER_LINE + tabSeconds));
}

/** The next multiple of 5 seconds below or above. */
export function stepLength(seconds: number, direction: -1 | 1): number {
  return within(direction < 0 ? (Math.ceil(seconds / STEP) - 1) * STEP : (Math.floor(seconds / STEP) + 1) * STEP);
}

/** Reads "3:45", "3.45" or "3" (minutes). Gives null for anything else, and for a length outside the limits. */
export function parseLength(text: string): number | null {
  const [, minutes, rest = '0'] = text.trim().match(/^(\d{1,2})(?:[:.,]([0-5]\d))?$/) ?? [];
  if (minutes === undefined) return null;
  const seconds = Number(minutes) * 60 + Number(rest);
  return seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ? seconds : null;
}

/** Writes 225 as "3:45". Parts of a second are left out. */
export function formatLength(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
