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

/** Writes a single note, such as "Bb", in the chosen naming. */
export function formatNote(note: string, naming: ChordNaming): string {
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
  const bass = chord.bass ? `/${formatNote(chord.bass, naming)}` : '';
  return formatNote(chord.root, naming) + chord.suffix + bass;
}

/** Writes a key such as "Bm" or "Bb" in the chosen naming. */
export function formatKey(key: string, naming: ChordNaming = 'english'): string {
  return key.endsWith('m') ? `${formatNote(key.slice(0, -1), naming)}m` : formatNote(key, naming);
}

const KEY = /^([A-Ha-h])([#♯b♭]?)\s*(m|min|minor|moll|maj|major|dur|dúr)?$/u;

/** Reads a typed key such as "Am", "bb" or "H minor". Returns the stored form, or null if it isn't a key. */
export function parseKey(input: string, naming: ChordNaming = 'english'): string | null {
  const [, letter, sign = '', mode = ''] = KEY.exec(input.trim().normalize('NFC')) ?? [];
  if (!letter) return null;
  const root = readNote(letter.toUpperCase(), sign, naming);
  return root && root + (/^(m|min|minor|moll)$/.test(mode) ? 'm' : '');
}
