// Tapping along with a song. See "Practice: tapping along" in PLAN.md.
import type { Tap, Timing } from './timeline';

/** Something that can be tapped: a line that begins, or a chord above its words. */
export type Step = {
  line: string;
  /** The ID of the chord, if this step is one, or if one stands at the very start of the line. */
  chord?: string | undefined;
  /** The line begins here. */
  begins: boolean;
  /** The number of its section. */
  section: number;
};

/** A step that was tapped. */
export type Done = { step: number; at: number };

type Line = { id: string; chords: readonly { id: string; at: number }[] };

/** The steps of a song, from top to bottom. The lines have the chords that get a tap, or none. */
export function tapSteps(sections: readonly (readonly Line[])[]): Step[] {
  return sections.flatMap((lines, section) =>
    lines.flatMap(({ id, chords }): Step[] => {
      const [first, ...others] = chords.toSorted((a, b) => a.at - b.at);
      const own = (chord: string): Step => ({ line: id, chord, begins: false, section });
      if (first?.at === 0) return [{ line: id, chord: first.id, begins: true, section }, ...others.map((chord) => own(chord.id))];
      return [{ line: id, begins: true, section }, ...(first ? [first, ...others] : []).map((chord) => own(chord.id))];
    }),
  );
}

/** The number of the step that is expected next. `steps.length` stands for the end of the song. */
export function expectedStep(steps: readonly Step[], tapped: readonly number[]): number {
  const last = tapped.at(-1);
  if (last === undefined) return 0;
  const next = last + 1;
  const sectionEnds = steps[next]?.section !== steps[last]?.section;
  if (!sectionEnds || !tapped.slice(0, -1).includes(last)) return next;
  return Math.max(...tapped) + 1;
}

/** The numbers of the steps that belong to the given times. Times of lines that aren't shown have none. */
export function stepsOf(steps: readonly Step[], taps: readonly Tap[]): number[] {
  return taps.flatMap(({ line, chord }) => {
    const found = steps.findIndex((step) => (line === undefined ? !step.begins && step.chord === chord : step.begins && step.line === line));
    return found < 0 ? [] : [found];
  });
}

/** The old times that stay when a song is corrected from `start` on. */
export const tapsBefore = (taps: readonly Tap[], start: number): Tap[] => taps.filter(({ at }) => at < start - 1e-6);

type Session = {
  steps: readonly Step[];
  /** The times from before, when a song is corrected. */
  old: Timing | null;
  /** When the correction began, by the old times. 0 for a song from its start. */
  start: number;
  done: readonly Done[];
};

const toTap = (steps: readonly Step[], { step, at }: Done): Tap[] => {
  const tapped = steps[step];
  if (!tapped) return [];
  return [{ at, ...(tapped.begins && { line: tapped.line }), ...(tapped.chord !== undefined && { chord: tapped.chord }) }];
};

/** The lines that were passed over, apart from those that are played at another time. */
function leftOut({ steps, old, start, done }: Session, taps: readonly Tap[], ends: boolean): string[] {
  const played = new Set(taps.map(({ line }) => line));
  const passed = new Set(old && start > 0 ? old.skipped : []);
  const pass = (from: number, to: number) => steps.slice(from, Math.max(from, to)).forEach(({ line }) => passed.add(line));
  const first = done[0]?.step ?? 0;
  // The lines above a correction were not passed over now.
  let next = old && start > 0 ? first : 0;
  for (const { step } of done) {
    pass(next, step);
    next = step + 1;
  }
  if (ends) pass(Math.max(-1, ...stepsOf(steps, taps)) + 1, steps.length);
  return [...passed].filter((line) => !played.has(line));
}

/** The times of a song that has been tapped to its end. */
export function finishTaps(session: Session, end: number): Timing {
  const { steps, old, start, done } = session;
  const taps = [...(old ? tapsBefore(old.taps, start) : []), ...done.flatMap((one) => toTap(steps, one))];
  return { taps, end, skipped: leftOut(session, taps, true) };
}

/** The times of a song that was corrected up to the last tap. Later ones move along with it. */
export function keepRest(session: Session & { old: Timing }): Timing {
  const { steps, old, start, done } = session;
  const last = done.at(-1);
  const [tap] = last ? toTap(steps, last) : [];
  if (!tap) return old;
  const kept = tapsBefore(old.taps, start);
  const later = old.taps.slice(kept.length);
  // The same line or chord, at the old time that is nearest.
  const same = later.filter((one) => (tap.line === undefined ? one.line === undefined && one.chord === tap.chord : one.line === tap.line));
  const match = same.toSorted((a, b) => Math.abs(a.at - tap.at) - Math.abs(b.at - tap.at))[0];
  const moved = match ? tap.at - match.at : 0;
  const rest = match ? later.slice(later.indexOf(match) + 1) : later.filter(({ at }) => at > tap.at);
  const taps = [...kept, ...done.flatMap((one) => toTap(steps, one)), ...rest.map((one) => ({ ...one, at: one.at + moved }))];
  return { taps, end: Math.max(tap.at, old.end + moved), skipped: leftOut(session, taps, false) };
}
