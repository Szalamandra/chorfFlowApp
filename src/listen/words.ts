// The words of a song as the word model knows them. See "Recordings: finding the lines" in PLAN.md.
import { splitLetters } from '@/music/graphemes';

/** The letters that are looked for. Number 0 is a rest, and number 1 the gap between two words. */
export const ALPHABET = ['', ' ', ...'abcdefghijklmnopqrstuvwxyz\'áéíóöőúüűäßàâçèêëîïôùûñ'];

/** The letters of a word, and where each of them stands in the line, counted in visible characters. */
export type Word = { letters: number[]; at: number[] };

const plain = (letter: string) => letter.normalize('NFD').replace(/\p{M}/gu, '');

function numberOf(letter: string): number {
  const exact = ALPHABET.indexOf(letter);
  return exact > 1 ? exact : ALPHABET.indexOf(plain(letter), 2);
}

/** The words of a line that can be heard. Anything with a digit is left out. */
export function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  let word: Word = { letters: [], at: [] };
  let hasDigit = false;
  const end = () => {
    if (word.letters.length > 0 && !hasDigit) words.push(word);
    word = { letters: [], at: [] };
    hasDigit = false;
  };
  splitLetters(text).forEach((letter, at) => {
    const small = letter.toLowerCase().replace(/[’‘`´]/u, "'").normalize('NFC');
    if (/^\p{N}/u.test(small)) hasDigit = true;
    else if (!/^[\p{L}']/u.test(small)) end();
    else {
      const number = numberOf(small);
      if (number > 1) {
        word.letters.push(number);
        word.at.push(at);
      }
    }
  });
  end();
  // A word needs a letter, and not only an apostrophe.
  return words.filter(({ letters }) => letters.some((number) => ALPHABET[number] !== "'"));
}
