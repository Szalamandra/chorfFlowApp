// Puts the bars of a chord chart into rows. See "Chord charts: showing them" in PLAN.md.
// The screen and the PDF both use this, so they can't disagree. Sizes are multiples of the text size.
import { ticksPerMeasure, type TimeSignature } from '@/song/schema';

import { beatName, isOnBeat } from './chart-places';
import { line, svg, type Drawing } from './diagrams';
import { escapeXml } from './escape';
import { splitLetters } from './graphemes';

/** A chart with the names of its chords as they are shown. */
export type NamedChart = { id: string; timeSignature: TimeSignature; measures: { id: string; chords: ({ id: string; tick: number } & ChordName)[] }[] };

export type ChordName = {
  name: string;
  /** What a tap on it opens, where that isn't the name on the screen. */
  key?: string;
};
type RowChord = ChordName & {
  id: string;
  /** The left end of the name, and the room that it takes. */
  x: number;
  width: number;
  /** When it starts, in a bar where that has to be said. */
  beat: string | null;
};
type RowBar = {
  id: string;
  number: number;
  x: number;
  width: number;
  /** An empty bar that plays the bar before again. */
  repeats: boolean;
  chords: RowChord[];
};
export type ChartRow = {
  id: string;
  size: number;
  width: number;
  height: number;
  /** Where the bars start, below the time signature. */
  top: number;
  /** The first row also has the time signature. */
  time: string | null;
  bars: RowBar[];
};

const BARS_IN_ROW = [4, 2, 1];
/** The empty space at both ends of a bar. */
const PAD = 0.4;
const GAP = 0.4;
const BEAT_SIZE = 0.62;
const BODY = 1.9;
const BEATS = 0.75;
const TIME = 1;

// The widest that these letters are in the bold sans-serif fonts of Android and Windows, where 1 is the text size.
const LETTERS: [RegExp, number][] = [
  [/[ijlI|.,:;' ]/, 0.33],
  [/[()frt/°-]/, 0.44],
  [/[0-9acekszvxyJ]/, 0.58],
  [/[a-ln-vx-z#FLZ]/, 0.62],
  [/[EPSVXYTABCKRU+]/, 0.72],
  [/[A-LN-VX-Z]/, 0.79],
];
/** Any other sign, such as an m or an emoji. */
const WIDEST = 1;
/** For fonts that are a little wider. */
const SPARE = 1.03;

const nameWidth = (name: string) => splitLetters(name).reduce((sum, letter) => sum + (LETTERS.find(([letters]) => letters.test(letter.normalize('NFD')[0] ?? ''))?.[1] ?? WIDEST), 0) * SPARE;

type Name = ChordName & { id: string; tick: number; beat: string | null; width: number };

function measureNames({ chords }: NamedChart['measures'][number], timeSignature: TimeSignature): Name[] {
  const between = chords.some(({ tick }) => !isOnBeat(tick, timeSignature));
  return chords.toSorted((a, b) => a.tick - b.tick).map((chord) => {
    const beat = between ? beatName(chord.tick, timeSignature) : null;
    return { ...chord, beat, width: Math.max(nameWidth(chord.name), beat ? nameWidth(beat) * BEAT_SIZE : 0) };
  });
}

const widthOf = (names: readonly Name[]) => names.reduce((sum, { width }) => sum + width, 0) + GAP * Math.max(0, names.length - 1);

/** Puts each name at its time, and pushes names that would touch apart. They have to fit into `room`. */
function placeNames(names: readonly Name[], length: number, room: number): number[] {
  const places: number[] = [];
  let free = 0;
  for (const { tick, width } of names) {
    const x = Math.max((tick / length) * room, free);
    places.push(x);
    free = x + width + GAP;
  }
  let end = room;
  for (let i = names.length - 1; i >= 0; i--) {
    places[i] = Math.max(0, Math.min(places[i] ?? 0, end - (names[i]?.width ?? 0)));
    end = (places[i] ?? 0) - GAP;
  }
  return places;
}

/** `width` and `size` can be in any unit, such as points of the screen or of the paper. */
export function layoutChart({ id, timeSignature, measures }: NamedChart, width: number, size: number): ChartRow[] {
  const length = ticksPerMeasure(timeSignature);
  const measured = measures.map((bar) => ({ id: bar.id, names: measureNames(bar, timeSignature) }));
  const widest = Math.max(1, ...measured.map(({ names }) => widthOf(names) + 2 * PAD));
  const inRow = BARS_IN_ROW.find((count) => widest * size <= width / count) ?? 1;
  const own = Math.min(size, width / inRow / widest);
  const barWidth = width / inRow;
  const first = measured.findIndex(({ names }) => names.length > 0);

  return Array.from({ length: Math.ceil(measures.length / inRow) }, (_, r): ChartRow => {
    const bars = measured.slice(r * inRow, (r + 1) * inRow).map((bar, i): RowBar => {
      const [index, x] = [r * inRow + i, i * barWidth];
      const places = placeNames(bar.names, length, barWidth / own - 2 * PAD);
      return {
        id: bar.id,
        number: index + 1,
        x,
        width: barWidth,
        repeats: bar.names.length === 0 && first >= 0 && index > first,
        chords: bar.names.map((name, n) => ({ id: name.id, name: name.name, ...(name.key ? { key: name.key } : {}), x: x + (PAD + (places[n] ?? 0)) * own, width: name.width * own, beat: name.beat })),
      };
    });
    const beats = bars.some(({ chords }) => chords.some(({ beat }) => beat !== null));
    const top = (r === 0 ? TIME : 0) * own;
    return {
      id: bars[0]?.id ?? id,
      size: own,
      width: bars.length * barWidth,
      height: top + (BODY + (beats ? BEATS : 0)) * own,
      top,
      time: r === 0 ? `${timeSignature.beats}/${timeSignature.unit}` : null,
      bars,
    };
  });
}

export type ChartColors = {
  /** The names of the chords. */
  chord: string;
  /** The bar lines. */
  line: string;
  /** The time signature, the numbers of the beats and the sign for a repeated bar. */
  mark: string;
};

const short = (value: number) => Math.round(value * 100) / 100;

export function drawChartRow({ size, width, height, top, time, bars }: ChartRow, colors: ChartColors): Drawing {
  const text = (x: number, y: number, fontSize: number, fill: string, content: string, weight: string, anchor = 'start') =>
    `<text x="${short(x)}" y="${short(y + fontSize * 0.35)}" font-size="${short(fontSize)}" font-weight="${weight}" font-family="sans-serif" text-anchor="${anchor}" fill="${fill}">${escapeXml(content)}</text>`;
  const pen = size / 14;
  const middle = height - (BODY / 2) * size;
  const parts: string[] = [];

  if (time) parts.push(text(width - pen, top * 0.42, size * 0.7, colors.mark, time, 'normal', 'end'));
  // The outer lines stay inside the picture.
  for (const x of [...bars.map((bar) => Math.max(bar.x, pen / 2)), width - pen / 2]) parts.push(line(short(x), short(top), short(x), short(height), colors.line, short(pen)));
  for (const { x, width: wide, repeats, chords } of bars) {
    if (repeats) {
      const [center, reach] = [x + wide / 2, size * 0.36];
      parts.push(line(short(center - reach), short(middle + reach), short(center + reach), short(middle - reach), colors.mark, short(size / 9)));
      for (const side of [-1, 1]) parts.push(`<circle cx="${short(center + side * reach * 0.8)}" cy="${short(middle + side * reach * 0.6)}" r="${short(size / 11)}" fill="${colors.mark}"/>`);
    }
    for (const chord of chords) {
      parts.push(text(chord.x, middle, size, colors.chord, chord.name, 'bold'));
      if (chord.beat) parts.push(text(chord.x, top + (BEATS * 0.62) * size, size * BEAT_SIZE, colors.mark, chord.beat, 'normal'));
    }
  }
  return svg(short(width), short(height), parts);
}
