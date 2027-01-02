// When the lines of a song are sung in a recording. See "Recordings: finding the lines" in PLAN.md.
import type { SongDoc } from '@/song/schema';

import { align, EAR, type Letters, type SungPass } from './align';
import { wordsOf, type Word } from './words';

/** One time that a line is sung, in seconds. */
export type Sung = {
  line: string;
  from: number;
  /** When its last letter begins. */
  to: number;
  /** When the letters that were heard begin, with their places in the line. Both only go up. */
  letters: { at: number; time: number }[];
  /** It was found at two different places, so it has to be checked. */
  unsure: boolean;
};

type Heard = Letters & { frame: number };

/** The lines that can be listened for, from top to bottom. */
export function singable(song: SongDoc): { id: string; words: Word[]; startsSection: boolean }[] {
  return song.sections.flatMap(({ blocks }) => {
    const lines = blocks.flatMap((block) => (block.type === 'lyric' ? [{ id: block.id, words: wordsOf(block.text) }] : [])).filter(({ words }) => words.length > 0);
    return lines.map((line, i) => ({ ...line, startsSection: i === 0 }));
  });
}

const isNear = (a: SungPass, b: SungPass, frames: number) =>
  a.line === b.line && Math.abs(a.words[0]![0]! - b.words[0]![0]!) <= frames && Math.abs(a.words.at(-1)![0]! - b.words.at(-1)![0]!) <= frames;

/** All times that the lines are sung, in the order of the recording. */
export async function findLines(song: SongDoc, heard: Heard, pause?: (share: number) => Promise<void> | void): Promise<Sung[]> {
  const lines = singable(song);
  const chain = lines.map(({ words, startsSection }) => ({ words: words.map(({ letters }) => letters), startsSection }));
  const passes = await align(heard, chain, EAR, (share) => pause?.(share * 0.7));
  // Listening a second time, with less regard for short sounds, comes to another result where the first one was a guess.
  const others = await align(heard, chain, { ...EAR, still: 0.9 }, (share) => pause?.(0.7 + share * 0.3));
  return passes.map((pass) => {
    const { id, words } = lines[pass.line]!;
    const letters = words.flatMap(({ at }, w) => at.map((place, i) => ({ at: place, time: pass.words[w]![i]! * heard.frame })));
    return { line: id, from: letters[0]!.time, to: letters.at(-1)!.time, letters, unsure: !others.some((other) => isNear(pass, other, 1 / heard.frame)) };
  });
}
