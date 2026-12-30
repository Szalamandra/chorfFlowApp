// A long song is drawn in steps: only its first lines, and more when they are needed.
import type { PianoBlock, SongDoc, TabBlock } from './schema';

type Line = object;

/** Rows of notes are drawn in steps too, so their bars count as lines. A bar of piano notes is about as much work as two. */
function sizeOf(line: Line): number {
  const block = 'piano' in line ? line.piano : 'tab' in line ? line.tab : line;
  const { type, measures } = block as Partial<PianoBlock | TabBlock>;
  return type === 'piano' || type === 'tab' ? Math.max(1, (measures?.length ?? 0) * BAR[type]) : 1;
}
const BAR = { piano: 2, tab: 1 };

const sizeOfAll = (lines: readonly Line[]) => Math.max(1, lines.reduce((sum: number, line) => sum + sizeOf(line), 0));

/** The sections up to a number of lines. A section without lines counts as one. The last line may be drawn only in part, see `lastBars`. */
export function firstLines<Key extends string, Section extends { [K in Key]: readonly Line[] }>(sections: readonly Section[], key: Key, count: number): readonly Section[] {
  const first: Section[] = [];
  let left = count;
  for (const section of sections) {
    if (left <= 0) return first;
    const lines = section[key];
    let room = left;
    const until = lines.findIndex((line) => {
      if (room <= 0) return true;
      room -= sizeOf(line);
      return false;
    });
    first.push(until < 0 ? section : { ...section, [key]: lines.slice(0, until) });
    left -= sizeOfAll(lines);
  }
  return left >= 0 ? sections : first;
}

/** How many bars have to be drawn of the last line in `firstLines`, by its ID. All others are drawn whole. */
export function lastBars<Key extends string, Section extends { [K in Key]: readonly (Line & { id: string })[] }>(sections: readonly Section[], key: Key, count: number): { id: string; bars: number } | null {
  let left = count;
  for (const section of sections) {
    const lines = section[key];
    if (lines.length === 0) left--;
    for (const line of lines) {
      const size = sizeOf(line);
      if (left < size) return left <= 0 ? null : { id: line.id, bars: Math.ceil(left / ('piano' in line || ('type' in line && line.type === 'piano') ? BAR.piano : BAR.tab)) };
      left -= size;
    }
  }
  return null;
}

export const countLines = ({ sections }: Pick<SongDoc, 'sections'>): number => sections.reduce((sum, { blocks }) => sum + sizeOfAll(blocks), 0);

/** How many lines have to be drawn for this line or section to be among them, or 0 when it isn't in the song. */
export function lineNumber({ sections }: Pick<SongDoc, 'sections'>, id: string): number {
  let before = 0;
  for (const { id: sectionId, blocks } of sections) {
    if (sectionId === id) return before + 1;
    const index = blocks.findIndex((block) => block.id === id);
    if (index >= 0) return before + (index === 0 ? 0 : sizeOfAll(blocks.slice(0, index))) + 1;
    before += sizeOfAll(blocks);
  }
  return 0;
}

/** The rows that have one of the first bars in them. */
export const firstRows = <Row extends { bars: readonly { number: number }[] }>(rows: readonly Row[], bars: number): readonly Row[] => rows.filter((row) => (row.bars[0]?.number ?? 1) <= bars);
