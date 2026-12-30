// Which line or space a pitch stands on, and which sign it needs. See "Piano notes: as sheet music" in PLAN.md.
import { NOTES, pitchOf, transposeKey, type Accidentals } from './transpose';

/** How many sharps a key has, or flats when it is below 0. */
const MAJOR: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
const MINOR: Record<string, number> = { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 };

export type Alter = -1 | 0 | 1;
const LETTERS = 'CDEFGAB';
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
/** The letters in the order in which a key gets its sharps. Flats come in the opposite order. */
const SHARPS = [3, 0, 4, 1, 5, 2, 6];

export type Signature = {
  /** The sign of every letter, from C to B. */
  alters: readonly Alter[];
  /** The letters that have one, in the order in which they are written. */
  letters: readonly number[];
  sign: 'sharp' | 'flat';
  /** The leading note of a minor key. */
  leading: { letter: number; alter: Alter } | null;
};

export function signatureOf(key: string | undefined): Signature {
  const minor = key?.endsWith('m') ?? false;
  const count = (name: string) => (minor ? MINOR[name.slice(0, -1)] : MAJOR[name]);
  // There is no signature for G# major. Its twin is Ab major.
  const name = key === undefined || count(key) !== undefined ? key : transposeKey(transposeKey(key, 1), -1);
  const signs = name === undefined ? 0 : (count(name) ?? 0);
  const letters = (signs < 0 ? SHARPS.toReversed() : SHARPS).slice(0, Math.abs(signs));
  const alters = NATURAL.map((_, letter): Alter => (letters.includes(letter) ? (signs < 0 ? -1 : 1) : 0));
  let leading: Signature['leading'] = null;
  if (minor && name) {
    const letter = (LETTERS.indexOf(name[0] ?? 'A') + 6) % 7;
    const raised = (alters[letter] ?? 0) + 1;
    if (raised <= 1) leading = { letter, alter: raised as Alter };
  }
  return { alters, letters, sign: signs < 0 ? 'flat' : 'sharp', leading };
}

export type Spelled = {
  /** Counts the letters upwards. C4 is 28, and D4 is 29. */
  step: number;
  letter: number;
  alter: Alter;
  /** Such as "E#", in the English naming. */
  name: string;
};

export function spell(midi: number, { alters, leading }: Signature, accidentals: Accidentals): Spelled {
  const pitch = midi % 12;
  const isAt = (letter: number, alter: number) => ((NATURAL[letter] ?? 0) + alter + 12) % 12 === pitch;
  const inKey = alters.findIndex((alter, letter) => isAt(letter, alter));
  let [letter, alter]: [number, Alter] = [inKey, alters[inKey] ?? 0];
  if (inKey < 0 && leading && isAt(leading.letter, leading.alter)) ({ letter, alter } = leading);
  else if (inKey < 0) {
    const name = NOTES[accidentals][pitch] ?? 'C';
    letter = LETTERS.indexOf(name[0] ?? 'C');
    alter = pitchOf(name) === NATURAL[letter] ? 0 : accidentals === 'flat' ? -1 : 1;
  }
  const octave = Math.round((midi - (NATURAL[letter] ?? 0) - alter) / 12) - 1;
  return { step: octave * 7 + letter, letter, alter, name: `${LETTERS[letter]}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}` };
}
