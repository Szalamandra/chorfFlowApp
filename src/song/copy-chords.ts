// Copies the chords of one section to another. See "Copying chords to another section" in PLAN.md.
import { splitLetters } from '@/music/graphemes';

import { chordPlaces } from './edit';
import type { LyricLine, Section, SongDoc } from './schema';

const plain = (letter: string | undefined) => (letter ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const isLetter = (letter: string | undefined) => /^\p{L}/u.test(letter ?? '');

/** Hungarian writes every syllable with exactly one vowel letter, so its syllables can be counted exactly. */
export function isHungarian(song: SongDoc): boolean {
  const text = song.sections.flatMap(({ blocks }) => blocks.map((block) => (block.type === 'lyric' ? block.text : ''))).join(' ');
  return (text.match(/[áéíóöőúüű]/giu)?.length ?? 0) > text.length * 0.03;
}

/** The position of the vowel that each syllable is built around. */
function syllables(letters: string[], hungarian: boolean): number[] {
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
function syllableStart(letters: string[], vowel: number, first: boolean): number {
  let start = vowel;
  while (start > 0 && letters[start - 1]?.trim() !== '' && (first || start === vowel)) {
    if (!first && /^[aeiou]$/.test(plain(letters[start - 1]))) break;
    start--;
  }
  return start;
}

function placeChords(from: LyricLine, to: LyricLine, hungarian: boolean): { at: number[]; exact: boolean } {
  const [source, target] = [splitLetters(from.text), splitLetters(to.text)];
  const [sourceSyllables, targetSyllables] = [syllables(source, hungarian), syllables(target, hungarian)];
  const exact = sourceSyllables.length === targetSyllables.length;
  const wordStarts = chordPlaces(to.text).slice(0, -1);

  const at = from.chords.map((mark) => {
    if (mark.at >= source.length) return target.length;
    if (!exact) {
      const point = (mark.at / source.length) * target.length;
      return wordStarts.reduce((best, start) => (Math.abs(start - point) < Math.abs(best - point) ? start : best), wordStarts[0] ?? 0);
    }
    const isFirst = (letters: string[], vowels: number[], n: number) => {
      const word = letters.slice(0, vowels[n]).findLastIndex((letter) => letter.trim() === '') + 1;
      return n === 0 || (vowels[n - 1] ?? 0) < word;
    };
    // The syllable that the chord stands on, counted by where syllables start.
    const n = sourceSyllables.findLastIndex((vowel, i) => syllableStart(source, vowel, isFirst(source, sourceSyllables, i)) <= mark.at);
    const vowel = targetSyllables[Math.max(0, n)];
    return vowel === undefined ? 0 : syllableStart(target, vowel, isFirst(target, targetSyllables, Math.max(0, n)));
  });
  return { at, exact };
}

const wordLines = (section: Section | undefined) =>
  (section?.blocks ?? []).filter((block): block is LyricLine => block.type === 'lyric' && block.text.trim() !== '');

/** `check` lists the lines where the places are only estimated. */
export function copyChords(song: SongDoc, fromId: string, toId: string, newId: () => string): { song: SongDoc; check: string[] } {
  const hungarian = isHungarian(song);
  const sources = wordLines(song.sections.find(({ id }) => id === fromId));
  const changed = new Map<string, LyricLine>();
  const check: string[] = [];
  wordLines(song.sections.find(({ id }) => id === toId)).forEach((line, i) => {
    const source = sources[i];
    if (!source || source.chords.length === 0 || line.chords.length > 0) return;
    const { at, exact } = placeChords(source, line, hungarian);
    changed.set(line.id, { ...line, chords: source.chords.map(({ chord }, c) => ({ id: newId(), at: at[c] ?? 0, chord })) });
    if (!exact) check.push(line.id);
  });
  if (changed.size === 0) return { song, check };
  const sections = song.sections.map((section) =>
    section.id === toId ? { ...section, blocks: section.blocks.map((block) => changed.get(block.id) ?? block) } : section,
  );
  return { song: { ...song, sections }, check };
}
