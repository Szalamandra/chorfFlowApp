// Puts the bars of piano notes into rows, and draws a row as an SVG picture. The screen and the PDF both use
// this. See "Piano notes: showing them" in PLAN.md.
import { heldNotes, type HeldNotes } from '@/song/held-notes';
import { ticksPerMeasure, TICKS_PER_QUARTER, type PianoBlock } from '@/song/schema';

import { line, svg, type Drawing } from './diagrams';
import { isBlackKey, type NoteName } from './note-names';
import { wrapBars } from './wrap-bars';

type Hand = 'L' | 'R';
type Measure = PianoBlock['measures'][number];

/** The line of one pitch. */
type Lane = {
  /** Null for the empty line of a hand without notes. */
  midi: number | null;
  /** Null when both hands share the line. */
  hand: Hand | null;
  y: number;
};
type Bar = {
  id: string;
  /** Counted from 1. */
  number: number;
  /** Where its left line stands. */
  x: number;
  width: number;
  notes: { x: number; y: number; width: number; midi: number; hand: Hand }[];
  beats: { x: number; number: number }[];
};

export type PianoRow = {
  /** The ID of its first bar. */
  id: string;
  /** The size that all others follow from. */
  size: number;
  /** The height of a line. */
  lineHeight: number;
  /** From top to bottom. */
  lanes: Lane[];
  /** The names of the hands, above their lines. */
  headings: { hand: Hand; y: number }[];
  bars: Bar[];
  width: number;
  height: number;
  /** Below 1 for a bar that is too wide, or a row that is too high. */
  scale: number;
};

type Options = {
  width: number;
  size: number;
  /** A line for each pitch in the row of bars, or for every half tone of the whole part. */
  pitches: 'used' | 'all';
  maxHeight?: number;
};

// All sizes are compared with `size`.
/** The size of the names, and the width of a letter in them. */
const NAME = 0.85;
const LETTER = 0.6 * NAME;
const LINE = { used: 1.35, all: 1.05 };
/** The least space between two blocks, or beside a bar line. */
const SPACE = 0.12;
/** Room on both sides of a name inside its block, together. */
const PADDING = 0.3;
/** Room for the names of the pitches, such as "C#4". */
const NAMES = 2;
const HEADING = 1.2;
const HAND_GAP = 0.35;
const TOP = 0.1;
const BEATS = 1.25;
const BEAT_SIZE = 0.72;
/** The least width of a quarter note. */
const QUARTER = 1.3;

/** The least width of a block. The name of a black key can have two letters. */
const blockWidth = (midi: number) => (isBlackKey(midi) ? 2 : 1) * LETTER + PADDING;

/** Finds how wide a bar has to be at least, so that every block has room for its name. */
function measure(bar: Measure, number: number, { timeSignature }: PianoBlock, pitches: Options['pitches']) {
  const length = ticksPerMeasure(timeSignature);
  const { beats, unit } = timeSignature;
  const beatWidth = String(beats).length * 0.6 * BEAT_SIZE + 0.35;
  let perTick = Math.max(QUARTER / TICKS_PER_QUARTER, (beatWidth * unit) / (4 * TICKS_PER_QUARTER));
  for (const note of bar.notes) {
    const beside = bar.notes.filter(({ midi, hand, tick }) => midi === note.midi && (pitches === 'all' || hand === note.hand) && tick > note.tick);
    const room = Math.min(length, ...beside.map(({ tick }) => tick)) - note.tick;
    perTick = Math.max(perTick, (blockWidth(note.midi) + SPACE) / room);
  }
  return { measure: bar, number, width: SPACE + perTick * length };
}

const inOrder = (pitches: Iterable<number>) => [...new Set(pitches)].sort((a, b) => b - a);

/** The lines of a row of bars, from top to bottom, still in parts of `size`. */
function lanesOf(bars: readonly Measure[], piano: PianoBlock, pitches: Options['pitches']) {
  const lanes: Lane[] = [];
  const headings: PianoRow['headings'] = [];
  const every = piano.measures.flatMap(({ notes }) => notes);
  let y = TOP;
  const add = (midi: number | null, hand: Hand | null) => {
    lanes.push({ midi, hand, y });
    y += LINE[pitches];
  };
  if (pitches === 'all') {
    const used = every.map(({ midi }) => midi);
    const [low, high] = used.length > 0 ? [Math.min(...used), Math.max(...used)] : [60, 71];
    for (let midi = high; midi >= low; midi--) add(midi, null);
  } else {
    const here = bars.flatMap(({ notes }) => notes);
    for (const hand of ['R', 'L'] as const) {
      if (every.length > 0 && !every.some((note) => note.hand === hand)) continue;
      if (lanes.length > 0) y += HAND_GAP;
      headings.push({ hand, y });
      y += HEADING;
      const own = inOrder(here.filter((note) => note.hand === hand).map(({ midi }) => midi));
      if (own.length === 0) add(null, hand);
      for (const midi of own) add(midi, hand);
    }
  }
  return { lanes, headings, bottom: y };
}

/** Makes one block of a held note. At the end of a row, it goes on at the start of the next one. */
function joinHeld(bars: Bar[], notes: (readonly { id: string }[])[], { on, from }: HeldNotes): void {
  const last = bars.at(-1);
  const placed = new Map(bars.flatMap((bar, i) => bar.notes.map((block, n) => [notes[i]?.[n]?.id ?? '', { bar, block }] as const)));
  // From the last one back, so that a note over several bars becomes one block too.
  for (const [id, { bar, block }] of [...placed].reverse()) {
    if (from.has(id) && bar === bars[0]) [block.x, block.width] = [bar.x, block.x + block.width - bar.x];
    const nextId = on.get(id);
    if (nextId === undefined || !last) continue;
    const next = placed.get(nextId);
    block.width = (next ? next.block.x + next.block.width : last.x + last.width) - block.x;
    if (next) next.bar.notes = next.bar.notes.filter((other) => other !== next.block);
  }
}

/** `width`, `size` and `maxHeight` can be in any unit, such as points of the screen or of the paper. */
export function layoutPiano(piano: PianoBlock, { width, size, pitches, maxHeight = Infinity }: Options): PianoRow[] {
  const length = ticksPerMeasure(piano.timeSignature);
  const { beats } = piano.timeSignature;
  const room = Math.max(1, width / size - NAMES);
  const held = heldNotes(piano);
  const measured = piano.measures.map((bar, i) => measure(bar, i + 1, piano, pitches));
  return wrapBars(measured, room).map(({ bars: group, stretch }): PianoRow => {
    const { lanes, headings, bottom } = lanesOf(group.map((bar) => bar.measure), piano, pitches);
    const laneY = (midi: number, hand: Hand) => lanes.find((lane) => lane.midi === midi && (lane.hand === null || lane.hand === hand))?.y ?? 0;
    let x = NAMES;
    const bars = group.map(({ measure: { id, notes }, number, width: least }): Bar => {
      const left = x;
      const wide = least * stretch;
      x += wide;
      const perTick = (wide - SPACE) / length;
      const at = (tick: number) => left + SPACE + perTick * tick;
      return {
        id,
        number,
        x: left * size,
        width: wide * size,
        notes: notes.map(({ tick, durationTicks, midi, hand }) => ({
          x: at(tick) * size,
          y: laneY(midi, hand) * size,
          width: Math.max(blockWidth(midi), perTick * durationTicks - SPACE) * size,
          midi,
          hand,
        })),
        beats: Array.from({ length: beats }, (_, i) => ({ x: at((i * length) / beats) * size, number: i + 1 })),
      };
    });
    if (held.on.size > 0) joinHeld(bars, group.map((bar) => bar.measure.notes), held);
    const total = x * size;
    const height = (bottom + BEATS) * size;
    return {
      id: group[0]?.measure.id ?? piano.id,
      size,
      lineHeight: LINE[pitches] * size,
      lanes: lanes.map((lane) => ({ ...lane, y: lane.y * size })),
      headings: headings.map((heading) => ({ ...heading, y: heading.y * size })),
      bars,
      width: total,
      height,
      // Stretched rows may differ from the width by a rounding error.
      scale: Math.min(total > width + 1e-6 ? width / total : 1, height > maxHeight ? maxHeight / height : 1),
    };
  });
}

/** Whether both hands play in this part. */
export const isForTwoHands = ({ measures }: PianoBlock) => new Set(measures.flatMap(({ notes }) => notes.map(({ hand }) => hand))).size === 2;

type PianoColors = {
  /** The blocks of the right hand, and the text on them. */
  right: string;
  onRight: string;
  /** The outline of the left hand, and the text inside. */
  left: string;
  onLeft: string;
  /** The names of pitches and hands, and the beats. */
  name: string;
  /** Bar lines. */
  line: string;
  /** The thin lines of the grid. */
  thin: string;
  /** Behind the lines of black keys. */
  shade: string;
};

const short = (value: number) => Math.round(value * 100) / 100;
export const HANDS: Record<Hand, string> = { R: 'Right hand', L: 'Left hand' };

/** Draws a row. `nameOf` writes a pitch in the key and the naming on the screen. */
export function drawPianoRow({ size, lineHeight, lanes, headings, bars, width, height }: PianoRow, nameOf: (midi: number) => NoteName, colors: PianoColors): Drawing {
  const text = (x: number, y: number, fontSize: number, fill: string, content: string, anchor = 'middle', weight = 'normal') =>
    `<text x="${short(x)}" y="${short(y + fontSize * 0.35)}" font-size="${short(fontSize)}" font-weight="${weight}" font-family="monospace" text-anchor="${anchor}" fill="${fill}">${content}</text>`;
  const rect = (x: number, y: number, w: number, h: number, more: string) => `<rect x="${short(x)}" y="${short(y)}" width="${short(w)}" height="${short(h)}" ${more}/>`;
  const pen = size / 16;
  const left = bars[0]?.x ?? 0;
  const parts: string[] = [];

  // The lines of a hand, or of both, stand together.
  const groups = (headings.length > 0 ? headings.map(({ hand }) => hand) : [null]).map((hand) => lanes.filter((lane) => lane.hand === hand));
  const spans = groups.map((group) => ({ top: group[0]?.y ?? 0, bottom: (group.at(-1)?.y ?? 0) + lineHeight }));
  for (const { midi, hand, y } of lanes) if (hand === null && midi !== null && isBlackKey(midi)) parts.push(rect(left, y, width - left, lineHeight, `fill="${colors.shade}"`));
  for (const { y, midi } of lanes) {
    parts.push(line(short(left), short(y), short(width), short(y), colors.thin, short(pen * 0.6)));
    if (midi === null) continue;
    const { note, octave } = nameOf(midi);
    parts.push(text((NAMES - 0.25) * size, y + lineHeight / 2, size * NAME, colors.name, `${note}${octave}`, 'end'));
  }
  for (const { hand, y } of headings) parts.push(text(0, y + (HEADING * size) / 2, size * 0.8, colors.name, HANDS[hand], 'start'));
  for (const { top, bottom } of spans) {
    parts.push(line(short(left), short(bottom), short(width), short(bottom), colors.thin, short(pen * 0.6)));
    for (const bar of bars) for (const { x, number } of bar.beats) if (number > 1) parts.push(line(short(x), short(top), short(x), short(bottom), colors.thin, short(pen * 0.6)));
    for (const x of [...bars.map((bar) => bar.x), width - pen]) parts.push(line(short(x), short(top), short(x), short(bottom), colors.line, short(pen * 1.5)));
  }
  const bottom = spans.at(-1)?.bottom ?? 0;
  for (const bar of bars) {
    for (const { x, y, width: wide, midi, hand } of bar.notes) {
      const [inset, stroke] = [lineHeight * 0.07, pen * 1.6];
      const look = hand === 'R' ? `fill="${colors.right}"` : `fill="none" stroke="${colors.left}" stroke-width="${short(stroke)}"`;
      const edge = hand === 'R' ? 0 : stroke / 2;
      parts.push(rect(x + edge, y + inset + edge, wide - 2 * edge, lineHeight - 2 * (inset + edge), `rx="${short(size * 0.22)}" ${look}`));
      const { note } = nameOf(midi);
      parts.push(text(x + (PADDING / 2) * size, y + lineHeight / 2, size * NAME, hand === 'R' ? colors.onRight : colors.onLeft, note, 'start', 'bold'));
    }
    for (const { x, number } of bar.beats) parts.push(text(x + (LETTER / 2) * size, bottom + size * 0.7, size * BEAT_SIZE, colors.name, String(number)));
  }
  return svg(short(width), short(height), parts);
}
