// What hearing a recording gives, on the phone and in the browser preview.
import type { Letters } from './align';
import type { ChordScores } from './chords';

export type Heard = {
  /** The length of the recording. */
  seconds: number;
  /** How much higher or lower than usual it is tuned, in hundredths of a half tone. */
  cents: number;
  chords: ChordScores;
  /** Only with the file for the words. */
  letters: (Letters & { frame: number }) | null;
};

/** What the module and the helper of the browser preview give. The numbers are 32-bit floats. */
export type RawHeard = { seconds: number; cents: number; chordFrame: number; chords: Uint8Array; letterFrame: number; letters: Uint8Array | null };

const numbers = (bytes: Uint8Array) => {
  // A copy, because the numbers have to begin at a multiple of four.
  const { buffer } = new Uint8Array(bytes);
  return new Float32Array(buffer);
};

export function readHeard({ seconds, cents, chordFrame, chords, letterFrame, letters }: RawHeard, alphabet: number): Heard {
  const values = letters && numbers(letters);
  return {
    seconds,
    cents,
    chords: { frame: chordFrame, values: numbers(chords) },
    letters: values && { frame: letterFrame, frames: Math.floor(values.length / alphabet), letters: alphabet, values },
  };
}

/** Thrown when listening was stopped by `signal`. */
export class Stopped extends Error {}
