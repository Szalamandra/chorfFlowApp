// The guitar tunings to choose from. See "Guitar tabs: bars and tunings" in PLAN.md.
import { formatNote, type ChordNaming } from './chord';

/** The pitch of each open string as a MIDI number, from the highest string to the lowest. */
export const TUNINGS = [
  { name: 'Standard', strings: [64, 59, 55, 50, 45, 40] },
  { name: 'Drop D', strings: [64, 59, 55, 50, 45, 38] },
  { name: 'Half a tone lower', strings: [63, 58, 54, 49, 44, 39] },
  { name: 'Open G', strings: [62, 59, 55, 50, 43, 38] },
  { name: 'DADGAD', strings: [62, 57, 55, 50, 45, 38] },
] as const;

export const STANDARD: number[] = [...TUNINGS[0].strings];

const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const isSame = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((pitch, i) => pitch === b[i]);

/** The names of the strings, from the highest to the lowest. A high E is written small. */
export function stringNames(tuning: readonly number[], naming: ChordNaming): string[] {
  return tuning.map((midi, i) => {
    const name = formatNote(NOTES[midi % 12] ?? '', naming);
    return i === 0 && name === 'E' ? 'e' : name;
  });
}

/** The name of a tuning, or its notes if it isn't one of the list. */
export function tuningName(tuning: readonly number[], naming: ChordNaming): string {
  return TUNINGS.find(({ strings }) => isSame(strings, tuning))?.name ?? tuningNotes(tuning, naming);
}

/** The notes of the open strings, from the lowest to the highest. */
export const tuningNotes = (tuning: readonly number[], naming: ChordNaming) =>
  tuning.map((midi) => formatNote(NOTES[midi % 12] ?? '', naming)).reverse().join(' ');

/** What stands above a tab, or null for the standard tuning. */
export function tuningNote(tuning: readonly number[], naming: ChordNaming): string | null {
  if (isSame(tuning, STANDARD)) return null;
  const [name, notes] = [tuningName(tuning, naming), tuningNotes(tuning, naming)];
  return name === notes ? `Tuning: ${notes}` : `Tuning: ${name}, ${notes}`;
}
