// The notes of a chord. See "The notes of a chord" in PLAN.md.
import { Chord as Theory, Note } from 'tonal';

import type { Chord } from '@/song/schema';

export type ChordNotes = {
  /** From the root upwards, in English spelling. */
  notes: string[];
  bass?: string;
};

// Musicians use these for more than one chord, so any answer could be wrong.
const UNSURE = new Set(['2', 'm2', '7alt']);

/** Other ways to write a suffix, turned into the ones the theory library knows. */
function commonSpelling(suffix: string): string {
  const spelled = suffix
    .replace(/♯/gu, '#')
    .replace(/♭/gu, 'b')
    .replace(/△/gu, 'Δ')
    // m7-5 and 7-9, as in many European songbooks
    .replace(/(\d)-(?=5|9)/gu, '$1b')
    .replace(/6\/9$/u, '69')
    .replace(/7\/9$/u, '9');
  if (spelled === 'mi') return 'm';
  return spelled === '4' ? 'sus4' : spelled;
}

const plain = (note: string) => (/bb|##/u.test(note) ? Note.simplify(note) : note);

/** Gives null when the notes aren't known. */
export function chordNotes(chord: Chord): ChordNotes | null {
  if ('text' in chord) return null;
  const suffix = commonSpelling(chord.suffix);
  if (UNSURE.has(suffix)) return null;
  // The root is given apart from the suffix, because "C" with "b5" would otherwise be read as Cb.
  const found = Theory.getChord(suffix, chord.root);
  if (found.empty || !found.tonic) return null;
  return { notes: found.notes.map(plain), ...(chord.bass ? { bass: chord.bass } : {}) };
}
