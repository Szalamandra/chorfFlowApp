// Corrects when lines are sung. See "Recordings: the draft" in PLAN.md.
import type { Sung } from './lines';

/** Beyond this, in seconds, the times of the syllables were wrong too. */
const FAR = 1;

const inOrder = (sung: readonly Sung[]) => sung.toSorted((a, b) => a.from - b.from);

/** The number of the time of this line that is nearest, or -1. */
export const nearest = (sung: readonly Sung[], line: string, at: number): number =>
  sung.reduce((best, one, i) => (one.line === line && (best < 0 || Math.abs(one.from - at) < Math.abs(sung[best]!.from - at)) ? i : best), -1);

/** A line begins at this time. */
export function setLine(sung: readonly Sung[], line: string, at: number): Sung[] {
  const found = nearest(sung, line, at);
  const old = sung[found];
  const blank: Sung = { line, from: at, to: at, letters: [], unsure: false };
  if (!old) return inOrder([...sung, blank]);
  const isBetween = ({ from }: Sung) => from > Math.min(old.from, at) && from < Math.max(old.from, at);
  if (!old.unsure && sung.some((one) => one.line !== line && isBetween(one))) return inOrder([...sung, blank]);
  const by = at - old.from;
  const moved = Math.abs(by) > FAR ? blank : { ...old, from: at, to: old.to + by, letters: old.letters.map((letter) => ({ ...letter, time: letter.time + by })), unsure: false };
  return inOrder(sung.map((one) => (one === old ? moved : one)));
}

/** The line isn't sung at this time. */
export const removeTime = (sung: readonly Sung[], index: number): Sung[] => sung.filter((_, i) => i !== index);
