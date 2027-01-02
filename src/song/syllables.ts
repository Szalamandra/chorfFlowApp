// Where the syllables of a line are. See "Copying chords to another section" in PLAN.md.
import type { SongDoc } from './schema';

const plain = (letter: string | undefined) => (letter ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const isLetter = (letter: string | undefined) => /^\p{L}/u.test(letter ?? '');

/** Hungarian writes every syllable with exactly one vowel letter, so its syllables can be counted exactly. */
export function isHungarian(song: SongDoc): boolean {
  const text = song.sections.flatMap(({ blocks }) => blocks.map((block) => (block.type === 'lyric' ? block.text : ''))).join(' ');
  return (text.match(/[áéíóöőúüű]/giu)?.length ?? 0) > text.length * 0.03;
}

/** The position of the vowel that each syllable is built around. */
export function syllables(letters: string[], hungarian: boolean): number[] {
  const isVowel = (i: number) => (hungarian ? /^[aeiou]$/ : /^[aeiouy]$/).test(plain(letters[i]));
  return letters.flatMap((_, i) => {
    if (!isVowel(i)) return [];
    if (hungarian) return [i];
    if (isVowel(i - 1)) return [];
    if (plain(letters[i]) === 'e' && !isLetter(letters[i + 1])) {
      // Silent, unless it is the only vowel of its word, as in "the". In "little", the "le" is a syllable.
      let before = i - 1;
      while (isLetter(letters[before]) && !isVowel(before)) before--;
      const endsInLe = plain(letters[i - 1]) === 'l' && isLetter(letters[i - 2]) && !isVowel(i - 2);
      if (isLetter(letters[before]) && !endsInLe) return [];
    }
    return [i];
  });
}

/** Where a syllable starts: at the consonant before its vowel, or at the start of the word. */
export function syllableStart(letters: string[], vowel: number, first: boolean): number {
  let start = vowel;
  while (start > 0 && letters[start - 1]?.trim() !== '' && (first || start === vowel)) {
    if (!first && /^[aeiou]$/.test(plain(letters[start - 1]))) break;
    start--;
  }
  return start;
}

/** Whether the syllable with this number is the first one of its word. */
export function isFirstOfWord(letters: string[], vowels: number[], n: number): boolean {
  const word = letters.slice(0, vowels[n]).findLastIndex((letter) => letter.trim() === '') + 1;
  return n === 0 || (vowels[n - 1] ?? 0) < word;
}

/** The positions where the syllables of a line start. */
export function syllableStarts(letters: string[], hungarian: boolean): number[] {
  const vowels = syllables(letters, hungarian);
  return vowels.map((vowel, n) => syllableStart(letters, vowel, isFirstOfWord(letters, vowels, n)));
}
