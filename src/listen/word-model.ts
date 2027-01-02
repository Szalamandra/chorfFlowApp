// The extra file for the words. See "Recordings: the file for the words" in PLAN.md.
import { ALPHABET } from './words';

/** The numbers that the model has for the letters of `ALPHABET`, in the same order. */
export const LETTER_NUMBERS = [
  0, 4, 3859, 3425, 40, 7699, 2802, 10104, 4039, 8345, 1489, 9597, 9308, 9354, 1422, 3401, 5262, 7851, 2545, 3270, 6500, 276, 9755, 6513, 2917, 4496, 5054, 9798, 7668, 1851, 5369, 3539, 9051, 4939,
  7397, 9453, 6927, 5304, 8580, 3898, 9870, 4621, 4392, 4150, 3188, 7290, 8706, 4070, 6122, 9571, 1913, 5140,
];

export const WORD_FILE_NAME = 'chordflow-words.onnx';
/** There is only this one file, so its size and its first part are enough to know it. */
export const WORD_FILE_SIZE = 366_697_972;
export const WORD_FILE_START = 65_536;
export const WORD_FILE_SUM = 2242759648;

/** A checksum of the first part of a file. */
export function sumOf(bytes: Uint8Array): number {
  let sum = 0x811c9dc5;
  for (const byte of bytes) sum = Math.imul(sum ^ byte, 0x01000193) >>> 0;
  return sum;
}

if (LETTER_NUMBERS.length !== ALPHABET.length) throw new Error('The letters of the word model are incomplete.');
