// Where the practice page is in a song. See "Practice" in PLAN.md.
// These functions also run on the thread that moves the text, so each is marked as a worklet.

/** A line with its place on the page, measured from the top of the page in screen points. */
export type LineBox = { id: string; top: number; bottom: number };

/** Something on the page: the heading, a section label or a line, with the empty space above it. */
export type PageItem = { id: string; gap: number; isLine: boolean };

/** Where the lines are when the items stand below each other. Null while a height is still missing. */
export function stack(items: readonly PageItem[], heights: ReadonlyMap<string, number>): LineBox[] | null {
  const lines: LineBox[] = [];
  let y = 0;
  for (const { id, gap, isLine } of items) {
    const height = heights.get(id);
    if (height === undefined) return null;
    const top = y + gap;
    y = top + height;
    if (isLine) lines.push({ id, top, bottom: y });
  }
  return lines;
}

/** The number of the line at `y`, or -1 when there are no lines. */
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

/** The points where a song starts and ends at the guide. */
export function range(lines: readonly LineBox[]): { start: number; end: number } {
  'worklet';
  return { start: lines[0]?.top ?? 0, end: lines[lines.length - 1]?.bottom ?? 0 };
}

/** Where the text is after `seconds` more, for a song of the given length. Never past either end. */
export function advance(lines: readonly LineBox[], y: number, seconds: number, length: number): number {
  'worklet';
  const { start, end } = range(lines);
  return Math.min(end, Math.max(start, y) + ((end - start) / length) * seconds);
}

/** How many seconds of the song have passed at `y`. */
export function timeAt(lines: readonly LineBox[], y: number, length: number): number {
  'worklet';
  const { start, end } = range(lines);
  return end > start ? Math.max(0, Math.min(1, (y - start) / (end - start))) * length : 0;
}

/** The point that a tap at `y` brings to the guide. */
export function landing(lines: readonly LineBox[], y: number): number {
  'worklet';
  const index = lineAt(lines, y);
  const line = lines[index];
  if (!line) return y;
  if (y < line.top) return line.top;
  if (y < line.bottom) return y;
  return (lines[index + 1] ?? line).top;
}

/** The point in `after` that shows the same part of the same line as `y` does in `before`. */
export function samePlace(before: readonly LineBox[], after: readonly LineBox[], y: number): number {
  'worklet';
  const from = lineAt(before, y);
  for (let i = from; i >= 0; i--) {
    const old = before[i];
    const now = after.find((line) => line.id === old?.id);
    if (!old || !now) continue;
    if (i < from) return now.top;
    const part = old.bottom > old.top ? Math.max(0, Math.min(1, (y - old.top) / (old.bottom - old.top))) : 0;
    return now.top + part * (now.bottom - now.top);
  }
  return range(after).start;
}
