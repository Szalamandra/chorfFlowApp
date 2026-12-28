import { isHungarian } from './copy-chords';
import type { Block, Section, SongDoc } from './schema';

const NAMES = {
  english: { verse: (n: number) => `Verse ${n}`, others: ['Chorus', 'Intro', 'Bridge', 'Solo', 'Outro'] },
  hungarian: { verse: (n: number) => `${n}. versszak`, others: ['Refrén', 'Bevezető', 'Átkötő', 'Szóló', 'Befejezés'] },
};
const VERSE = /verse|versszak/i;

/** Names to choose from for a section, in the language of the song: the next verse, then the usual parts. */
export function sectionNames(song: SongDoc, sectionId: string): string[] {
  const { verse, others } = NAMES[isHungarian(song) ? 'hungarian' : 'english'];
  const above = song.sections.slice(0, song.sections.findIndex(({ id }) => id === sectionId));
  const own = song.sections.map(({ label }) => label.trim()).filter((label) => label !== '' && !VERSE.test(label));
  return [...new Set([verse(above.filter(({ label }) => VERSE.test(label)).length + 1), ...others, ...own])];
}

/** The name of a section, or its first words if it has none. */
export function describeSection({ label, blocks }: Section): string {
  if (label.trim()) return label.trim();
  const words = blocks.flatMap((block) => (block.type === 'lyric' && block.text.trim() ? [block.text.trim()] : []))[0];
  if (words) return `“${words}”`;
  const has = (type: Block['type']) => blocks.some((block) => block.type === type);
  return has('tab') ? 'Section with a guitar tab' : has('piano') ? 'Section with piano notes' : has('chart') ? 'Section with a chord chart' : 'Section without words';
}
