// Splits a lyric line into pieces that can wrap, with each chord above its letter.
// The screen and the PDF both use this, so they can't disagree.
import { splitLetters } from './graphemes';

/** The size of chord names, compared with the lyrics. */
export const CHORD_SCALE = 0.8;

export type PlacedChord = {
  at: number;
  name: string;
  /** What a tap on it opens, where that isn't the name on the screen. */
  key?: string;
};

export type Segment = {
  chord: string | null;
  text: string;
  /** The chord may hang over the letters after this segment. Otherwise the segment is as wide as its chord. */
  overhang: boolean;
  /** The word goes on in the next segment, so any gap is filled with a hyphen line. */
  joins: boolean;
};

/** Segments that stay together on one row. */
type Word = Segment[];

const isSpace = (letter: string) => /^\s+$/u.test(letter);

/** A rough text width, where 1 is the font size. Only used to decide whether chords could collide. */
export function estimateWidth(text: string): number {
  let width = 0;
  for (const letter of splitLetters(text)) {
    const plain = letter.normalize('NFD')[0] ?? '';
    if (/[\sijlI.,;:'!|()ftr-]/u.test(plain)) width += 0.3;
    else if (/[mwMW]/u.test(plain)) width += 0.85;
    else if (/[A-Z#]/u.test(plain)) width += 0.65;
    else width += 0.53;
  }
  return width;
}

function splitWords(text: string, chords: readonly PlacedChord[]): { chord: string | null; text: string }[][] {
  const letters = splitLetters(text);
  const chordsAt = new Map<number, string[]>();
  for (const { at, name } of chords) {
    const place = Math.max(0, Math.min(at, letters.length));
    chordsAt.set(place, [...(chordsAt.get(place) ?? []), name]);
  }

  const words: { chord: string | null; text: string }[][] = [];
  let word: { chord: string | null; text: string }[] = [];
  const closeWord = () => {
    if (word.length > 0) words.push(word);
    word = [];
  };

  for (let i = 0; i <= letters.length; i++) {
    const letter = letters[i];
    const previous = letters[i - 1];
    const insideWord = letter !== undefined && previous !== undefined && !isSpace(letter) && !isSpace(previous);
    for (const name of chordsAt.get(i) ?? []) {
      // Chords between words, or after the last one, may move to the next row on their own.
      if (!insideWord) closeWord();
      word.push({ chord: name, text: '' });
    }
    if (letter === undefined) break;

    const segment = word.at(-1) ?? { chord: null, text: '' };
    if (word.length === 0) word.push(segment);
    segment.text += letter;
    const next = letters[i + 1];
    if (isSpace(letter) && next !== undefined && !isSpace(next)) closeWord();
  }
  closeWord();
  return words;
}

export function layoutLine(text: string, chords: readonly PlacedChord[]): Word[] {
  const words = splitWords(text, chords);
  const flat = words.flat();
  let index = 0;

  return words.map((word) =>
    word.map((segment, position) => {
      const following = flat.slice(++index);
      const joins = word.slice(position + 1).some((s) => s.text.trim() !== '') && !/\s$/u.test(segment.text);
      if (segment.chord === null) return { ...segment, overhang: false, joins };

      const nextChord = following.findIndex((s) => s.chord !== null);
      const free = (nextChord < 0 ? following : following.slice(0, nextChord)).reduce((sum, s) => sum + estimateWidth(s.text), 0);
      const own = estimateWidth(segment.text);
      const needed = estimateWidth(segment.chord) * CHORD_SCALE * 1.15 + 0.3;
      const extra = needed - own;
      // At most one letter-height of overhang, so a chord at the end of a row stays on the screen.
      const overhang = extra > 0 && extra <= 1 && (nextChord < 0 || extra <= free);
      return { ...segment, overhang, joins };
    }),
  );
}
