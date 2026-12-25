import { countGraphemes, splitGraphemes } from 'unicode-segmenter/grapheme';

/** Splits text into visible characters. "ő" is one letter, however it was typed. */
export function splitLetters(text: string): string[] {
  return Array.from(splitGraphemes(text));
}

export function countLetters(text: string): number {
  return countGraphemes(text);
}
