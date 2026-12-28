// The name and octave of a pitch. They are never stored. See "Piano notes: pitch and names" in PLAN.md.
import { formatNote, type ChordNaming } from './chord';
import { NOTES, type Accidentals } from './transpose';

export type NoteName = {
  /** Such as "Bb", without the octave. */
  note: string;
  /** Middle C, MIDI number 60, starts octave 4. */
  octave: number;
};

export function noteName(midi: number, accidentals: Accidentals, naming: ChordNaming): NoteName {
  return { note: formatNote(NOTES[accidentals][midi % 12] ?? '', naming), octave: Math.floor(midi / 12) - 1 };
}

export const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);
