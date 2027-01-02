// How loud a recording is. See "Recordings: listening with the microphone" in PLAN.md.

/** The page asks this often how loud it is. */
export const LEVEL_MS = 100;
/** How many of the last levels are judged: four seconds. */
export const LEVELS = 40;

/** Below this, it is only the noise of the microphone. */
const QUIET = 0.005;
/** From here on, the microphone can't follow the sound any more. */
const FULL = 0.99;
/** This many moments that are too loud spoil the chords. One clap doesn't. */
const TOO_MANY = 4;

/** What is wrong with the last levels, from 0 to 1. Too little to tell anything counts as fine. */
export function judge(levels: readonly number[]): 'fine' | 'quiet' | 'loud' {
  const last = levels.slice(-LEVELS);
  if (last.filter((level) => level >= FULL).length >= TOO_MANY) return 'loud';
  return last.length === LEVELS && Math.max(...last) < QUIET ? 'quiet' : 'fine';
}

/** How far the display goes, from 0 to 1. Ears hear loudness in steps of ten times, so the display shows it that way. */
export const levelShare = (level: number): number => Math.min(1, Math.max(0, 1 + Math.log10(Math.max(level, 1e-6)) / 2.5));
