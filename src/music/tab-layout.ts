// Puts the bars of a guitar tab into rows, and draws a row as an SVG picture. The screen and the PDF both use
// this, so they can't disagree. See "Guitar tabs: showing them" in PLAN.md.
import { ticksPerMeasure, TICKS_PER_QUARTER, type TabBlock } from '@/song/schema';

import { line, svg, type Drawing } from './diagrams';
import { tabMarks, type TabMark } from './tab-marks';

type Bar = {
  id: string;
  /** Counted from 1. */
  number: number;
  /** Where its left line stands. */
  x: number;
  width: number;
  notes: { x: number; string: number; fret: number }[];
  marks: { x: number; string: number; mark: TabMark }[];
  beats: { x: number; number: number }[];
};

export type TabRow = {
  /** The ID of its first bar. */
  id: string;
  /** The height of the fret numbers. All other sizes follow from it. */
  size: number;
  strings: number;
  bars: Bar[];
  width: number;
  height: number;
  /** Below 1 for a bar that is too wide on its own. */
  scale: number;
};

// All sizes are compared with the size of the fret numbers.
/** The width of a digit or a mark in a fixed-width font. */
const DIGIT = 0.6;
/** The least space between two things on a string, or beside a bar line. */
const SPACE = 0.35;
const STRING_GAP = 1.2;
const TOP = 0.65;
const BEATS = 1.5;
const BEAT_SIZE = 0.72;
/** Room for the names of the strings. */
const NAMES = 1.75;
/** The least width of a quarter note. */
const QUARTER = 1.3;

const half = (fret: number) => (String(fret).length * DIGIT) / 2;

type Measured = { measure: TabBlock['measures'][number]; number: number; before: number; perTick: number; width: number };

/** Finds how wide a bar has to be at least, so that nothing in it touches. */
function measure(bar: TabBlock['measures'][number], number: number, tab: TabBlock, marks: ReadonlyMap<string, TabMark>): Measured {
  const length = ticksPerMeasure(tab.timeSignature);
  const { beats, unit } = tab.timeSignature;
  const columns = new Map<number, number>();
  for (const { tick, fret } of bar.notes) columns.set(tick, Math.max(columns.get(tick) ?? 0, half(fret)));
  const onsets = [...columns].sort(([a], [b]) => a - b);

  const beatWidth = String(beats).length * DIGIT * BEAT_SIZE + SPACE;
  let perTick = Math.max(QUARTER / TICKS_PER_QUARTER, (beatWidth * unit) / (4 * TICKS_PER_QUARTER));
  onsets.forEach(([tick, width], i) => {
    const [next, nextWidth] = onsets[i + 1] ?? [length, 0];
    perTick = Math.max(perTick, (width + nextWidth + SPACE) / (next - tick));
  });

  // A mark stands halfway between its notes, or close to the left of its note when the other one is in an earlier bar.
  let before = SPACE * 1.4 + (onsets[0]?.[1] ?? 0);
  for (const note of bar.notes) {
    if (!marks.has(note.id)) continue;
    const previous = lastBefore(bar.notes, note);
    if (previous) perTick = Math.max(perTick, (half(previous.fret) + half(note.fret) + DIGIT + SPACE) / (note.tick - previous.tick));
    else before = Math.max(before, SPACE + DIGIT + half(note.fret) + SPACE / 2);
  }
  return { measure: bar, number, before, perTick, width: before + perTick * length };
}

const lastBefore = (notes: TabBlock['measures'][number]['notes'], { string, tick }: { string: number; tick: number }) =>
  notes.filter((note) => note.string === string && note.tick < tick).sort((a, b) => b.tick - a.tick)[0];

/** `width` and `size` can be in any unit, such as points of the screen or of the paper. */
export function layoutTab(tab: TabBlock, width: number, size: number): TabRow[] {
  const marks = tabMarks(tab);
  const length = ticksPerMeasure(tab.timeSignature);
  const room = Math.max(1, width / size - NAMES);
  const groups: Measured[][] = [];
  let used = Infinity;
  tab.measures.forEach((bar, i) => {
    const measured = measure(bar, i + 1, tab, marks);
    if (used + measured.width > room) {
      groups.push([]);
      used = 0;
    }
    groups.at(-1)?.push(measured);
    used += measured.width;
  });

  let above = 1;
  return groups.map((group, row): TabRow => {
    const natural = group.reduce((sum, bar) => sum + bar.width, 0);
    const full = Math.max(1, room / natural);
    const stretch = row === groups.length - 1 ? Math.min(above, full) : full;
    above = stretch;
    let x = NAMES;
    const bars = group.map(({ measure: { id, notes }, number, before, width: least }): Bar => {
      const left = x;
      const wide = least * stretch;
      x += wide;
      const at = (tick: number) => (left + before + ((wide - before) * tick) / length) * size;
      return {
        id,
        number,
        x: left * size,
        width: wide * size,
        notes: notes.map(({ tick, string, fret }) => ({ x: at(tick), string, fret })),
        marks: notes.flatMap((note) => {
          const mark = marks.get(note.id);
          if (!mark) return [];
          const previous = lastBefore(notes, note);
          const [end, start] = [at(note.tick) - half(note.fret) * size, previous && at(previous.tick) + half(previous.fret) * size];
          return [{ x: start === undefined ? end - (DIGIT / 2 + SPACE / 2) * size : (start + end) / 2, string: note.string, mark }];
        }),
        beats: Array.from({ length: tab.timeSignature.beats }, (_, i) => ({ x: at((i * length) / tab.timeSignature.beats), number: i + 1 })),
      };
    });
    const strings = tab.tuning.length;
    const total = x * size;
    return {
      id: group[0]?.measure.id ?? tab.id,
      size,
      strings,
      bars,
      width: total,
      height: (TOP + STRING_GAP * (strings - 1) + BEATS) * size,
      // Stretched rows may differ from the width by a rounding error.
      scale: total > width + 1e-6 ? width / total : 1,
    };
  });
}

export type TabColors = {
  /** The fret numbers. */
  number: string;
  /** The strings and bar lines. */
  string: string;
  /** The names of the strings and the beats. */
  name: string;
  mark: string;
};

const short = (value: number) => Math.round(value * 100) / 100;

/** Draws a row. `names` are those of the strings, from the highest to the lowest. */
export function drawTabRow({ size, strings, bars, width, height }: TabRow, names: readonly string[], colors: TabColors): Drawing {
  const text = (x: number, y: number, fontSize: number, fill: string, content: string, weight = 'normal') =>
    `<text x="${short(x)}" y="${short(y + fontSize * 0.35)}" font-size="${short(fontSize)}" font-weight="${weight}" font-family="monospace" text-anchor="middle" fill="${fill}">${content}</text>`;
  const stringY = (string: number) => (TOP + STRING_GAP * (string - 1)) * size;
  const [left, right] = [bars[0]?.x ?? 0, width];
  const pen = size / 16;
  const parts: string[] = [];

  for (let string = 1; string <= strings; string++) {
    const y = stringY(string);
    const name = names[string - 1] ?? '';
    parts.push(text((NAMES / 2 - 0.1) * size, y, size * (name.length > 1 ? 0.7 : 0.85), colors.name, name));
    // The string leaves room for what stands on it, so no background is needed behind the numbers.
    const taken = bars
      .flatMap((bar) => [
        ...bar.notes.filter((note) => note.string === string).map((note) => ({ x: note.x, half: (half(note.fret) + 0.08) * size })),
        ...bar.marks.filter((mark) => mark.string === string).map((mark) => ({ x: mark.x, half: (DIGIT / 2) * size })),
      ])
      .sort((a, b) => a.x - b.x);
    let from = left;
    for (const { x, half: side } of [...taken, { x: right, half: 0 }]) {
      if (x - side > from) parts.push(line(short(from), short(y), short(x - side), short(y), colors.string, short(pen)));
      from = Math.max(from, x + side);
    }
  }
  const [top, bottom] = [stringY(1) - pen / 2, stringY(strings) + pen / 2];
  for (const x of [...bars.map((bar) => bar.x), right - pen]) parts.push(line(short(x), short(top), short(x), short(bottom), colors.string, short(pen * 1.5)));
  for (const bar of bars) {
    for (const { x, string, fret } of bar.notes) parts.push(text(x, stringY(string), size, colors.number, String(fret), 'bold'));
    for (const { x, string, mark } of bar.marks) parts.push(text(x, stringY(string), size * 0.85, colors.mark, mark));
    for (const { x, number } of bar.beats) parts.push(text(x, stringY(strings) + size, size * BEAT_SIZE, colors.name, String(number)));
  }
  return svg(short(width), short(height), parts);
}
