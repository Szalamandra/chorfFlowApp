// Copies the chords of one section to another. See "Copying chords to another section" in PLAN.md.
import { splitLetters } from '@/music/graphemes';

import { chordPlaces } from './edit';
import type { LyricLine, Section, SongDoc } from './schema';
import { isFirstOfWord, isHungarian, syllables, syllableStart } from './syllables';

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
    // The syllable that the chord stands on, counted by where syllables start.
    const n = sourceSyllables.findLastIndex((vowel, i) => syllableStart(source, vowel, isFirstOfWord(source, sourceSyllables, i)) <= mark.at);
    const vowel = targetSyllables[Math.max(0, n)];
    return vowel === undefined ? 0 : syllableStart(target, vowel, isFirstOfWord(target, targetSyllables, Math.max(0, n)));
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
