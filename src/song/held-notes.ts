// Notes that go on in the next bar. See "Piano notes: held notes" in PLAN.md.
import { ticksPerMeasure, type PianoBlock } from './schema';

type PianoNote = PianoBlock['measures'][number]['notes'][number];

export const reachesEnd = ({ timeSignature }: Pick<PianoBlock, 'timeSignature'>, { tick, durationTicks }: Pick<PianoNote, 'tick' | 'durationTicks'>) => tick + durationTicks === ticksPerMeasure(timeSignature);

/** The note that sounds on the same key when the bar begins, in either hand. */
export const startsWith = (bar: PianoBlock['measures'][number] | undefined, midi: number) => bar?.notes.find((note) => note.tick === 0 && note.midi === midi);

export type HeldNotes = {
  /** The notes that go on in the next bar, with the ID of the note there. */
  on: ReadonlyMap<string, string>;
  /** The notes that go on from the bar before. */
  from: ReadonlySet<string>;
};

/** Finds the marks that count. */
export function heldNotes(piano: Pick<PianoBlock, 'timeSignature' | 'measures'>): HeldNotes {
  const on = new Map<string, string>();
  piano.measures.forEach(({ notes }, i) => {
    for (const note of notes) {
      if (!note.held || !reachesEnd(piano, note)) continue;
      const next = startsWith(piano.measures[i + 1], note.midi);
      if (next && next.hand === note.hand) on.set(note.id, next.id);
    }
  });
  return { on, from: new Set(on.values()) };
}

/** Removes the marks that don't count any more. Changes the part, so it is only for the editor's update functions. */
export function dropLooseHolds(piano: PianoBlock): void {
  const { on } = heldNotes(piano);
  for (const { notes } of piano.measures) for (const note of notes) if (note.held && !on.has(note.id)) delete note.held;
}
