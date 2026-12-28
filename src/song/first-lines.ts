import type { SongDoc } from './schema';

/** The sections up to a number of lines, so that a long song can be drawn in steps. A section without lines counts as one. */
export function firstLines<Key extends string, Section extends { [K in Key]: readonly unknown[] }>(sections: readonly Section[], key: Key, count: number): readonly Section[] {
  const first: Section[] = [];
  let left = count;
  for (const section of sections) {
    if (left <= 0) return first;
    const lines = section[key];
    first.push(lines.length > left ? { ...section, [key]: lines.slice(0, left) } : section);
    left -= Math.max(1, lines.length);
  }
  return left >= 0 ? sections : first;
}

export const countLines = ({ sections }: Pick<SongDoc, 'sections'>): number => sections.reduce((sum, { blocks }) => sum + Math.max(1, blocks.length), 0);

/** How many lines have to be drawn for this line or section to be among them, or 0 when it isn't in the song. */
export function lineNumber({ sections }: Pick<SongDoc, 'sections'>, id: string): number {
  let before = 0;
  for (const section of sections) {
    if (section.id === id) return before + 1;
    const index = section.blocks.findIndex((block) => block.id === id);
    if (index >= 0) return before + index + 1;
    before += Math.max(1, section.blocks.length);
  }
  return 0;
}
