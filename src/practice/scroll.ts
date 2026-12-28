// Where the lines of the practice page are. See "Practice" in PLAN.md, and timeline.ts for when they are played.

/** A line with its place on the page, measured from the top of the page in screen points. */
export type LineBox = { id: string; top: number; bottom: number };

/** Something on the page: the heading, a section label or a line, with the empty space above it. */
type PageItem = { id: string; gap: number; isLine: boolean };

/**
 * Where the lines are when the items stand below each other. `guess` stands in for a height that isn't known yet.
 * Without it, the result is null while a height is missing.
 */
export function stack(items: readonly PageItem[], heights: ReadonlyMap<string, number>, guess?: number): LineBox[] | null {
  const lines: LineBox[] = [];
  let y = 0;
  for (const { id, gap, isLine } of items) {
    const height = heights.get(id) ?? guess;
    if (height === undefined) return null;
    const top = y + gap;
    y = top + height;
    if (isLine) lines.push({ id, top, bottom: y });
  }
  return lines;
}

/** The usual height of a line, once the first `count` items are all known. A long song is drawn in steps, and can be played before the last one. */
export function usualHeight(items: readonly PageItem[], heights: ReadonlyMap<string, number>, count: number): number | undefined {
  if (items.slice(0, count).some(({ id }) => !heights.has(id))) return undefined;
  const known = items.flatMap(({ id, isLine }) => (isLine ? (heights.get(id) ?? []) : []));
  return known.length > 0 ? known.reduce((sum, height) => sum + height, 0) / known.length : undefined;
}

/** The number of the line at `y`, or -1 when there are no lines. Also runs on the thread that moves the text. */
export function lineAt(lines: readonly LineBox[], y: number): number {
  'worklet';
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((lines[middle]?.top ?? 0) <= y) low = middle;
    else high = middle - 1;
  }
  return high < 0 ? -1 : low;
}

/** The line that a tap at `y` means, or -1 above the first one. In a gap, it is the next line. Also runs on the thread that moves the text. */
export function tappedLine(lines: readonly LineBox[], y: number): number {
  'worklet';
  const index = lineAt(lines, y);
  const line = lines[index];
  if (!line || y < line.top) return -1;
  return y < line.bottom || index === lines.length - 1 ? index : index + 1;
}
