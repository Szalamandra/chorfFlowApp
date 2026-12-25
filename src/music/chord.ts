import type { Chord } from '@/song/schema';

/** Hungarian naming, also used in German: H is the English B, and B is the English Bb. */
export type ChordNaming = 'english' | 'hungarian';

const PARTS = /^([A-H])([#♯b♭]?)(.*?)(?:\/([A-H])([#♯b♭]?))?$/u;
// The building blocks of chord suffixes. Without this check, "Coda" would be read as a C chord.
const SUFFIX = /^(?:maj|min|dim|aug|sus|add|omit|alt|no|ma|mi|m|M|[0-9]|[#♯b♭+°øΔ△(),-]|\/(?=\d))*$/u;

function readNote(letter: string, sign: string, naming: ChordNaming): string | null {
  const accidental = sign === '♯' ? '#' : sign === '♭' ? 'b' : sign;
  if (naming === 'english') return letter === 'H' ? null : letter + accidental;
  if (letter === 'H') return `B${accidental}`;
  // "Bb" is accepted too, because English chord sheets write it that way.
  if (letter === 'B') return accidental === '#' ? null : 'Bb';
  return letter + accidental;
}

function writeNote(note: string, naming: ChordNaming): string {
  if (naming === 'english' || !note.startsWith('B')) return note;
  return note === 'Bb' ? 'B' : `H${note.slice(1)}`;
}

/** Reads a typed chord. Anything that isn't a chord is kept as text, and empty input gives null. */
export function parseChord(input: string, naming: ChordNaming = 'english'): Chord | null {
  const text = input.trim();
  if (text === '') return null;

  const [, letter, sign = '', suffix = '', bassLetter, bassSign = ''] = PARTS.exec(text) ?? [];
  if (!letter || !SUFFIX.test(suffix)) return { text };
  const root = readNote(letter, sign, naming);
  if (!root) return { text };
  if (!bassLetter) return { root, suffix };
  const bass = readNote(bassLetter, bassSign, naming);
  return bass ? { root, suffix, bass } : { text };
}

export function formatChord(chord: Chord, naming: ChordNaming = 'english'): string {
  if ('text' in chord) return chord.text;
  const bass = chord.bass ? `/${writeNote(chord.bass, naming)}` : '';
  return writeNote(chord.root, naming) + chord.suffix + bass;
}

/** Writes a key such as "Bm" or "Bb" in the chosen naming. */
export function formatKey(key: string, naming: ChordNaming = 'english'): string {
  return key.endsWith('m') ? `${writeNote(key.slice(0, -1), naming)}m` : writeNote(key, naming);
}
