// Puts the bars of piano notes into rows of sheet music, and draws a row as an SVG picture. The screen and the PDF
// both use this. See "Piano notes: as sheet music" in PLAN.md.
import { heldNotes, type HeldNotes } from '@/song/held-notes';
import { ticksPerMeasure, type PianoBlock } from '@/song/schema';

import { formatNote, type ChordNaming } from './chord';
import type { Drawing } from './diagrams';
import { groupBy } from './group-by';
import { signatureOf, spell, type Alter, type Signature } from './note-spelling';
import { SYMBOLS, UNITS, type SymbolName } from './note-symbols';
import { writeBar, type Written } from './rhythm';
import type { Accidentals } from './transpose';
import { wrapOneByOne } from './wrap-bars';

type Hand = 'L' | 'R';
type Clef = 'treble' | 'bass';

// All sizes in this file are counted in staff spaces, the distance between two staff lines.
type Shape =
  | { kind: 'symbol'; name: SymbolName; x: number; y: number }
  | { kind: 'box'; x: number; y: number; width: number; height: number }
  /** Goes from one end to the other, with the thickness downwards. */
  | { kind: 'beam'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'tie'; x1: number; x2: number; y: number; up: boolean }
  | { kind: 'dot'; x: number; y: number }
  | { kind: 'text'; x: number; y: number; text: string; size: number; middle?: boolean }
  | { kind: 'brace'; x: number; y: number; height: number };

export type SheetRow = {
  /** The ID of its first bar. */
  id: string;
  bars: { id: string; number: number; x: number; width: number }[];
  width: number;
  height: number;
  /** Below 1 for a bar that is too wide, or a row that is too high. */
  scale: number;
  /** The numbers of the bars whose rhythm can't be written exactly. */
  rounded: number[];
  /** The top line of each staff, and all that stands on the staves, in staff spaces. */
  staves: number[];
  shapes: Shape[];
  /** The width of a staff space. */
  size: number;
};

export type SheetOptions = {
  width: number;
  /** The width of a staff space, in the same unit. */
  size: number;
  /** The key on the Piano side. */
  key: string | undefined;
  accidentals: Accidentals;
  /** Writes the names of the notes beside them. */
  names: ChordNaming | null;
  maxHeight?: number;
};

const HEAD = 295 / UNITS;
const WHOLE_HEAD = 422 / UNITS;
const LINE = 0.13;
const STEM = 0.12;
const STEM_LENGTH = 3.5;
const BEAM = 0.5;
const BEAM_STEP = 0.75;
const LEDGER = 0.4;
/** The least room between two neighbours. */
const GAP = 0.35;
const DOT = 0.2;
const NAME = 1.45;
const LETTER = 0.62 * NAME;
const STAFF_GAP = 5;
const MARGIN = 0.4;
/** From the bar line to the first note, and at least from the last note to the bar line. */
const BAR_START = 1;
const BAR_END = 0.6;

const isUp = (row: 'up' | 'down' | null) => row === 'up';
/** The step on the top line. */
const TOP_LINE: Record<Clef, number> = { treble: 38, bass: 26 };
const yOf = (step: number, clef: Clef) => (TOP_LINE[clef] - step) / 2;
/** Where the sharps and flats of a key stand on a treble staff. On a bass staff, it is one space lower. */
const KEY_PLACES = { sharp: [0, 1.5, -0.5, 1, 2.5, 0.5, 2], flat: [2, 0.5, 2.5, 1, 3, 1.5, 3.5] };
const KEY_STEP = { sharp: 1, flat: 0.92 };
const SIGN: Record<`${Alter}`, 'flat' | 'natural' | 'sharp'> = { '-1': 'flat', '0': 'natural', '1': 'sharp' };
const boxOf = (name: SymbolName) => SYMBOLS[name].box.map((value) => value / UNITS) as [number, number, number, number];
const widthOf = (name: SymbolName) => boxOf(name)[2];

/** Chooses the clef that needs fewer ledger lines. */
function clefOf(hand: Hand, steps: readonly number[]): Clef {
  const ledgers = (clef: Clef) => steps.reduce((sum, step) => sum + Math.max(0, Math.floor((step - TOP_LINE[clef]) / 2), Math.floor((TOP_LINE[clef] - 8 - step) / 2)), 0);
  const difference = ledgers('treble') - ledgers('bass');
  return difference < 0 || (difference === 0 && hand === 'R') ? 'treble' : 'bass';
}

type Head = { id: string; midi: number; y: number; dx: number; sign: SymbolName | null; name: string | null; begins: boolean; tied: boolean };
type Placed = {
  item: Written;
  up: boolean;
  /** From the first note to the last one of a stem, from top to bottom. */
  heads: Head[];
  /** Moved to the right, next to the other voice. */
  shift: number;
};
/** What a staff has at one time. The measures are from the left edge of a head on the usual side of its stem. */
type Column = { tick: number; placed: Placed[]; signs: { name: SymbolName; x: number; y: number }[]; dots: { x: number; y: number }[]; names: { x: number; y: number; text: string }[]; left: number; right: number };
type StaffBar = { columns: Column[]; voices: Placed[][]; silent: boolean };
type MeasuredBar = {
  id: string;
  number: number;
  staves: StaffBar[];
  /** The least place of each time, and its share of any room that is left. */
  times: Map<number, { x: number; share: number }>;
  width: number;
  shares: number;
  rounded: boolean;
};

const headWidth = (item: Written) => (item.value === 1 ? WHOLE_HEAD : HEAD);

/** Puts the heads on a stem. Neighbouring notes stand on both sides of it. */
function placeHeads(item: Written, up: boolean, clef: Clef, spelled: (midi: number) => { step: number; name: string }): Head[] {
  const heads = item.notes.map(({ id, midi, begins, tied }) => {
    const { step, name } = spelled(midi);
    return { id, midi, y: yOf(step, clef), dx: 0, sign: null, name: begins ? name : null, begins, tied };
  });
  heads.sort((a, b) => (up ? b.y - a.y || a.midi - b.midi : a.y - b.y || b.midi - a.midi));
  let last: Head | undefined;
  for (const head of heads) {
    if (last && last.dx === 0 && Math.abs(head.y - last.y) < 1) head.dx = (up ? 1 : -1) * (headWidth(item) - STEM);
    last = head;
  }
  return heads.sort((a, b) => a.y - b.y);
}

/** Puts signs, dots and names beside the heads of one time. */
function measureColumn(tick: number, placed: Placed[], names: ChordNaming | null): Column {
  const [upper, lower] = placed;
  if (upper && lower && upper.heads.length > 0 && lower.heads.length > 0) {
    const distance = Math.min(...lower.heads.map(({ y }) => y)) - Math.max(...upper.heads.map(({ y }) => y));
    const rights = upper.heads.map(({ dx }) => dx + headWidth(upper.item));
    const lefts = lower.heads.map(({ dx }) => dx);
    if (distance < 1) lower.shift = Math.max(...rights) - Math.min(...lefts) + (upper.item.dotted ? 0.7 : 0) - (distance === 0.5 && !upper.item.dotted ? STEM : -0.1);
  }
  const all = placed.flatMap(({ heads, item, shift, up }) => heads.map((head) => ({ ...head, item, up, x: head.dx + shift })));
  const column: Column = { tick, placed, signs: [], dots: [], names: [], left: 0, right: 0 };
  if (all.length === 0) {
    column.right = Math.max(0, ...placed.map(({ item }) => widthOf(restOf(item)) + (item.dotted ? 0.6 : 0)));
    column.dots = placed.filter(({ item }) => item.dotted).map(({ item }) => ({ x: widthOf(restOf(item)) + 0.4, y: 1.5 }));
    return column;
  }
  const start = Math.min(...all.map(({ x }) => x));
  const isOutside = ({ y }: { y: number }) => y <= -1 || y >= 5;
  column.left = Math.max(-start, all.some(isOutside) ? LEDGER - start : 0);

  // Each sign goes as near to the notes as the signs above it allow.
  const stacks: { width: number; signs: { name: SymbolName; y: number }[] }[] = [];
  for (const { sign, y } of all.toSorted((a, b) => a.y - b.y)) {
    if (!sign) continue;
    const [, top, right, bottom] = boxOf(sign);
    const free = stacks.find(({ signs }) => signs.every((other) => other.y + boxOf(other.name)[3] <= y + top + 0.05 || y + bottom <= other.y + boxOf(other.name)[1] + 0.05));
    const stack = free ?? { width: 0, signs: [] };
    if (!free) stacks.push(stack);
    stack.signs.push({ name: sign, y });
    stack.width = Math.max(stack.width, right);
  }
  let x = -column.left - 0.2;
  for (const { width, signs } of stacks) {
    x -= width;
    column.signs.push(...signs.map((sign) => ({ ...sign, x: x + width - widthOf(sign.name) })));
    x -= 0.12;
  }
  if (stacks.length > 0) column.left = -x - 0.12;

  const edge = Math.max(...all.map(({ x: at, item }) => at + headWidth(item)));
  column.right = edge + (all.some(isOutside) ? LEDGER - 0.1 : 0);
  for (const { item, heads, shift, up } of placed) {
    if (!item.dotted) continue;
    const at = Math.max(...heads.map(({ dx }) => dx + headWidth(item))) + shift + 0.45;
    const used: number[] = [];
    for (const { y } of up ? heads : heads.toReversed()) {
      // Dots stand between the lines.
      const [first, second] = Number.isInteger(y) ? (up || item.stem === null ? [y - 0.5, y + 0.5] : [y + 0.5, y - 0.5]) : [y, up ? y - 1 : y + 1];
      const place = used.includes(first) ? second : first;
      if (!used.includes(place)) used.push(place);
    }
    column.dots.push(...used.map((y) => ({ x: at, y })));
    column.right = Math.max(column.right, at + DOT);
  }
  for (const { item, up, shift, heads } of placed)
    if (heads.length > 0 && item.value >= 8 && item.beam === null) column.right = Math.max(column.right, shift + (up ? HEAD : 0) + widthOf(up ? 'flag8up' : 'flag8down'));
  if (names) {
    const written = all.flatMap(({ name, y }) => (name === null ? [] : [{ text: formatNote(name, names), y }])).sort((a, b) => a.y - b.y);
    const rows: { at: number; end: number }[] = [{ at: column.right + 0.25, end: column.right + 0.25 }];
    let last = { y: -Infinity, row: 0 };
    for (const { text, y } of written) {
      // Neighbouring notes have their names side by side.
      const row = y - last.y < 1 && last.row === 0 ? 1 : 0;
      last = { y, row };
      if (row === 1 && rows.length < 2) rows.push({ at: 0, end: 0 });
      column.names.push({ text, y, x: row });
      const place = rows[row];
      if (place) place.end = Math.max(place.end, place.at + text.length * LETTER);
    }
    const [first, second] = rows;
    if (first && second) Object.assign(second, { at: first.end + 0.15, end: first.end + 0.15 + second.end });
    for (const name of column.names) name.x = rows[name.x]?.at ?? 0;
    if (written.length > 0) column.right = Math.max(...rows.map(({ end }) => end));
  }
  return column;
}

const restOf = ({ value }: Written): SymbolName => `rest${value}`;

/** Gives every note the sign that it needs, in the order in which they are played. */
function addSigns(columns: readonly Column[], signature: Signature, spelled: (midi: number) => { step: number; letter: number; alter: Alter }) {
  /** The last sign of each step, or null when the next note needs one in any case. */
  const last = new Map<number, Alter | null>();
  for (const { tick, placed } of columns) {
    const all = placed.flatMap((one) => one.heads);
    // A note from the bar before has no sign here. When it isn't in the key, the next one on its line shows its own.
    if (tick === 0)
      for (const { midi } of all.filter(({ begins }) => !begins)) {
        const { step, letter, alter } = spelled(midi);
        if (alter !== signature.alters[letter]) last.set(step, null);
      }
    const heads = all.filter(({ begins }) => begins);
    const alters = groupBy(heads, ({ midi }) => spelled(midi).step);
    for (const [step, same] of alters) {
      for (const head of same) {
        const { letter, alter } = spelled(head.midi);
        if (same.length > 1 || alter !== (last.has(step) ? last.get(step) : (signature.alters[letter] ?? 0))) head.sign = SIGN[`${alter}`];
        last.set(step, alter);
      }
      if (same.length > 1) last.set(step, null);
    }
  }
}

/** Whether the stems of a voice go up, one answer for each beam. */
function stemsOf(voice: readonly Written[], clef: Clef, spelled: (midi: number) => { step: number }): boolean[] {
  const middle = TOP_LINE[clef] - 4;
  const goesUp = (items: readonly Written[]) => {
    const steps = items.flatMap(({ notes }) => notes.map(({ midi }) => spelled(midi).step));
    return middle - Math.min(...steps) > Math.max(...steps) - middle;
  };
  return voice.map((item) => (item.stem ? isUp(item.stem) : goesUp(item.beam === null ? [item] : voice.filter(({ beam }) => beam === item.beam))));
}

/** The room that a time likes to have before the next one. */
const roomFor = (ticks: number) => 1.5 + 0.95 * Math.max(0, Math.log2(ticks / 60));

type Staff = { hand: Hand; clef: Clef };

function measureBar(bar: PianoBlock['measures'][number], number: number, staves: readonly Staff[], { timeSignature }: PianoBlock, held: HeldNotes, signature: Signature, { accidentals, names }: SheetOptions): MeasuredBar {
  const length = ticksPerMeasure(timeSignature);
  const spelled = (midi: number) => spell(midi, signature, accidentals);
  let rounded = false;
  const written = staves.map(({ hand, clef }): StaffBar => {
    const result = writeBar(
      bar.notes.filter((note) => note.hand === hand).map((note) => ({ ...note, from: held.from.has(note.id), on: held.on.has(note.id) })),
      timeSignature,
    );
    rounded ||= result.rounded;
    const voices = result.voices.map((voice) => {
      const stems = stemsOf(voice, clef, spelled);
      return voice.map((item, i): Placed => ({ item, up: stems[i] ?? true, heads: placeHeads(item, stems[i] ?? true, clef, spelled), shift: 0 }));
    });
    const silent = voices[0]?.[0]?.item.wholeBar ?? false;
    const byTick = groupBy(silent ? [] : voices.flat(), ({ item }) => item.tick);
    const bare = [...byTick].sort(([a], [b]) => a - b).map(([tick, placed]): Column => ({ tick, placed, signs: [], dots: [], names: [], left: 0, right: 0 }));
    addSigns(bare, signature, spelled);
    return { columns: bare.map(({ tick, placed }) => measureColumn(tick, placed, names)), voices, silent };
  });

  const ticks = [...new Set(written.flatMap(({ columns }) => columns.map(({ tick }) => tick)))].sort((a, b) => a - b);
  const times: MeasuredBar['times'] = new Map();
  const start = BAR_START + (number === 1 ? timeWidth(timeSignature) : 0);
  /** Where the last thing of each staff ends. */
  const ends = staves.map(() => start - GAP);
  let [x, shares] = [start, 0];
  ticks.forEach((tick, i) => {
    written.forEach(({ columns }, staff) => {
      const column = columns.find((other) => other.tick === tick);
      if (column) x = Math.max(x, (ends[staff] ?? 0) + GAP + column.left);
    });
    written.forEach(({ columns }, staff) => {
      const column = columns.find((other) => other.tick === tick);
      if (column) ends[staff] = x + column.right;
    });
    times.set(tick, { x, share: shares });
    const room = roomFor((ticks[i + 1] ?? length) - tick);
    shares += room;
    x += room;
  });
  const width = Math.max(x, ...ends.map((end) => end + BAR_END), start + 4);
  return { id: bar.id, number, staves: written, times, width, shares: shares || 1, rounded };
}

const timeWidth = ({ beats, unit }: PianoBlock['timeSignature']) => Math.max(String(beats).length, String(unit).length) * widthOf('digit0') + 0.9;

/** Collects the shapes of a staff, with y counted from its top line, and how far they reach. */
class Pen {
  shapes: Shape[] = [];
  top = -0.1;
  bottom = 4.1;
  reach(from: number, to: number) {
    this.top = Math.min(this.top, from);
    this.bottom = Math.max(this.bottom, to);
  }
  symbol(name: SymbolName, x: number, y: number) {
    const [, top, , bottom] = boxOf(name);
    this.reach(y + top, y + bottom);
    this.shapes.push({ kind: 'symbol', name, x, y });
  }
  box(x: number, y: number, width: number, height: number) {
    this.reach(y, y + height);
    this.shapes.push({ kind: 'box', x, y, width, height });
  }
  beam(x1: number, y1: number, x2: number, y2: number) {
    this.reach(Math.min(y1, y2), Math.max(y1, y2) + BEAM);
    this.shapes.push({ kind: 'beam', x1, y1, x2, y2 });
  }
  tie(x1: number, x2: number, y: number, up: boolean) {
    this.reach(y - (up ? 0.9 : 0), y + (up ? 0 : 0.9));
    this.shapes.push({ kind: 'tie', x1, x2, y, up });
  }
  text(x: number, y: number, text: string, size: number, middle = false) {
    this.reach(y - size / 2, y + size / 2);
    this.shapes.push({ kind: 'text', x, y, text, size, middle });
  }
}

const flagsOf = ({ value }: Written) => (value < 8 ? 0 : Math.log2(value) - 2);
/** Where a stem stands, compared with its column. */
const stemX = ({ up, shift }: Placed) => shift + (up ? HEAD - STEM : 0);

function drawStem(pen: Pen, placed: Placed, x: number, end: number) {
  const { up, heads } = placed;
  const [top, bottom] = [heads[0]?.y ?? 0, heads.at(-1)?.y ?? 0];
  const [from, to] = up ? [end, bottom - 0.168] : [top + 0.168, end];
  pen.box(x + stemX(placed), from, STEM, to - from);
}

/** Draws the stems of a beam, and gives back where it ends on each side. */
function drawBeam(pen: Pen, group: readonly { placed: Placed; x: number }[]): (x: number) => number {
  const up = group[0]?.placed.up ?? true;
  const direction = up ? -1 : 1;
  const stems = group.map(({ placed, x }) => ({ x: x + stemX(placed), near: (up ? placed.heads[0]?.y : placed.heads.at(-1)?.y) ?? 0, flags: flagsOf(placed.item) }));
  const [first, last] = [stems[0], stems.at(-1)];
  if (!first || !last) return () => 0;
  const most = Math.max(...stems.map(({ flags }) => flags));
  const least = 2.6 + (most - 1) * 0.6;
  // A beam leans with its notes, unless one between them reaches further.
  const outer = up ? Math.min(first.near, last.near) : Math.max(first.near, last.near);
  const level = stems.slice(1, -1).some(({ near }) => (up ? near < outer : near > outer));
  const lean = level ? 0 : Math.max(-1, Math.min(1, (last.near - first.near) * 0.5)) / Math.max(1, last.x - first.x);
  const at = (x: number) => first.near + direction * (STEM_LENGTH - 0.25) + lean * (x - first.x);
  // Moved away until every stem is long enough and reaches the middle line.
  const missing = Math.max(0, ...stems.map(({ x, near }) => Math.max(direction * (near + direction * least - at(x)), direction * (2 - at(x)))));
  const line = (x: number) => at(x) + direction * missing;
  group.forEach(({ placed, x }) => drawStem(pen, placed, x, line(x + stemX(placed))));

  const inward = up ? 0 : -BEAM;
  const right = last.x + STEM;
  pen.beam(first.x, line(first.x) + inward, right, line(right) + inward);
  for (let flag = 2; flag <= most; flag++) {
    const offset = inward - direction * BEAM_STEP * (flag - 1);
    const draw = (from: number, to: number) => pen.beam(from, line(from) + offset, to, line(to) + offset);
    let begin: number | null = null;
    stems.forEach(({ x, flags }, i) => {
      if (flags < flag) return;
      begin ??= i;
      if ((stems[i + 1]?.flags ?? 0) >= flag) return;
      // A note without a partner has a short piece, towards the note before it.
      if (begin < i) draw(stems[begin]?.x ?? x, x + STEM);
      else if (i === 0) draw(x, x + 1.1);
      else draw(x - 1.1 + STEM, x + STEM);
      begin = null;
    });
  }
  return line;
}

/** The ties of a staff that go on in the next bar: where each of them begins, by its key. */
type OpenTies = Map<number, { x: number; y: number; above: boolean }>;
/** How far a tie reaches when its other note is in another row. */
const CUT_TIE = 1;

/** Draws the notes of a staff in one bar. `at` tells where a time stands. */
function drawStaffBar(pen: Pen, { columns, voices, silent }: StaffBar, at: (tick: number) => number, middle: number, open: OpenTies) {
  if (silent) {
    open.clear();
    pen.symbol('rest1', middle - widthOf('rest1') / 2, 1);
    return;
  }
  for (const { tick, placed, signs, dots, names } of columns) {
    const x = at(tick);
    for (const { item, heads, shift } of placed) {
      if (heads.length === 0) pen.symbol(restOf(item), x, item.value === 1 ? 1 : 2);
      const symbol = item.value === 1 ? 'whole' : item.value === 2 ? 'half' : 'black';
      const width = headWidth(item);
      for (const { y, dx } of heads) pen.symbol(symbol, x + shift + dx, y);
      const ledger = (y: number) => {
        const beyond = heads.filter((head) => (y < 0 ? head.y <= y : head.y >= y));
        const [from, to] = [Math.min(...beyond.map(({ dx }) => dx)), Math.max(...beyond.map(({ dx }) => dx + width))];
        pen.box(x + shift + from - LEDGER, y - LINE / 2, to - from + LEDGER * 2, LINE);
      };
      const [top, bottom] = [heads[0]?.y ?? 0, heads.at(-1)?.y ?? 0];
      for (let y = -1; y >= top; y--) ledger(y);
      for (let y = 5; y <= bottom; y++) ledger(y);
    }
    for (const sign of signs) pen.symbol(sign.name, x + sign.x, sign.y);
    for (const dot of dots) pen.shapes.push({ kind: 'dot', x: x + dot.x, y: dot.y });
    for (const name of names) pen.text(x + name.x, name.y, name.text, NAME);
  }

  const before = new Map(open);
  open.clear();
  for (const voice of voices) {
    const beams = new Map<number, (x: number) => number>();
    const groups = groupBy(voice.filter(({ item }) => item.beam !== null), ({ item }) => item.beam ?? 0);
    for (const [beam, group] of groups) beams.set(beam, drawBeam(pen, group.map((placed) => ({ placed, x: at(placed.item.tick) }))));
    /** How far a note reaches on the side of its stem. */
    const tips = new Map<Placed, number>();
    for (const placed of voice) {
      const { item, up, heads } = placed;
      if (heads.length === 0 || item.value === 1) continue;
      const x = at(item.tick) + stemX(placed);
      const beam = item.beam === null ? undefined : beams.get(item.beam);
      if (beam) {
        tips.set(placed, beam(x));
        continue;
      }
      const near = (up ? heads[0]?.y : heads.at(-1)?.y) ?? 0;
      const length = STEM_LENGTH + (item.value === 32 ? 0.75 : 0);
      const end = up ? Math.min(2, near - length) : Math.max(2, near + length);
      tips.set(placed, end);
      drawStem(pen, placed, at(item.tick), end);
      if (item.value >= 8) pen.symbol(`flag${item.value as 8 | 16 | 32}${up ? 'up' : 'down'}`, x, end);
    }

    const tuplets = groupBy(voice.filter(({ item }) => item.tuplet), ({ item }) => item.tuplet?.tick ?? 0);
    for (const members of tuplets.values()) {
      const [first, last] = [members[0], members.at(-1)];
      const count = first?.item.tuplet?.count;
      if (!first || !last || !count || members.every(({ heads }) => heads.length === 0)) continue;
      const up = (members.find(({ heads }) => heads.length > 0) ?? first).up;
      const digit = `tuplet${count}` as const;
      const [left, , right] = boxOf(digit);
      const ends = members.map((placed) => tips.get(placed) ?? (up ? (placed.heads[0]?.y ?? 1) : (placed.heads.at(-1)?.y ?? 3)));
      const from = at(first.item.tick) + Math.min(0, first.shift);
      const to = at(last.item.tick) + (last.heads.length > 0 ? HEAD + last.shift : widthOf(restOf(last.item)));
      const center = (from + to) / 2;
      const y = up ? Math.min(-0.3, ...ends) - 0.5 : Math.max(4.3, ...ends) + 0.5;
      const { beam } = first.item;
      const joined = beam !== null && members.every(({ item }) => item.beam === beam) && voice.filter(({ item }) => item.beam === beam).length === members.length;
      const line = joined && beam !== null ? beams.get(beam) : undefined;
      if (line) {
        pen.symbol(digit, center - (left + right) / 2, line(center) + (up ? -0.4 : 1.9));
        continue;
      }
      pen.symbol(digit, center - (left + right) / 2, y + (up ? 0.3 : 1.2));
      const [bar, half] = [up ? y - 0.45 : y + 0.45, 0.9];
      if (to - from > half * 2 + 0.6) {
        pen.box(from, bar - LINE / 2, center - half - from, LINE);
        pen.box(center + half, bar - LINE / 2, to - center - half, LINE);
      }
      for (const x of [from, to - LINE]) pen.box(x, up ? bar : bar - 0.6, LINE, 0.6);
    }

    voice.forEach((placed, i) => {
      const { heads, item, shift, up } = placed;
      const next = voice[i + 1];
      heads.forEach((head, place) => {
        const above = item.stem ? up : heads.length > 1 ? place < heads.length / 2 : !up;
        const left = at(item.tick) + shift + head.dx - 0.08;
        const side = (over: boolean) => (over ? -0.35 : 0.35);
        if (!head.begins && !voice.slice(0, i).some((earlier) => earlier.heads.some(({ id }) => id === head.id))) {
          const start = before.get(head.midi);
          pen.tie(start?.x ?? left - CUT_TIE, left, head.y + side(start?.above ?? above), start?.above ?? above);
        }
        if (!head.tied) return;
        const from = left + headWidth(item) + 0.16;
        const other = next?.heads.find(({ id }) => id === head.id);
        if (next && other) pen.tie(from, at(next.item.tick) + next.shift + other.dx - 0.08, head.y + side(above), above);
        else open.set(head.midi, { x: from, y: head.y + side(above), above });
      });
    });
  }
}

/** `width`, `size` and `maxHeight` can be in any unit, such as points of the screen or of the paper. */
export const layoutSheet = (piano: PianoBlock, options: SheetOptions): SheetRow[] => [...layoutOneByOne(piano, options)];

/** The same, but a row is made only when it is asked for. A long piece takes a moment as a whole. */
export function* layoutOneByOne(piano: PianoBlock, options: SheetOptions): Generator<SheetRow, undefined> {
  const { width, size, key, accidentals, maxHeight = Infinity } = options;
  const { timeSignature, measures } = piano;
  const signature = signatureOf(key);
  const every = measures.flatMap(({ notes }) => notes);
  const staves = (['R', 'L'] as const).flatMap((hand): Staff[] => {
    const own = every.filter((note) => note.hand === hand);
    if (every.length > 0 && own.length === 0) return [];
    return [{ hand, clef: clefOf(hand, own.map(({ midi }) => spell(midi, signature, accidentals).step)) }];
  });

  const left = staves.length > 1 ? 1.3 : 0.1;
  const keyStep = KEY_STEP[signature.sign];
  const head = left + 3.7 + (signature.letters.length > 0 ? signature.letters.length * keyStep + 0.3 : 0);
  const held = heldNotes(piano);
  function* measured() {
    for (const [i, bar] of measures.entries()) yield measureBar(bar, i + 1, staves, piano, held, signature, options);
  }
  const drawRow = ({ bars: group, stretch }: { bars: ReturnType<typeof measureBar>[]; stretch: number }): SheetRow => {
    const pens = staves.map(() => new Pen());
    pens.forEach((pen, staff) => {
      const clef = staves[staff]?.clef ?? 'treble';
      pen.symbol(clef, left + 0.6, clef === 'treble' ? 3 : 1);
      signature.letters.forEach((_, i) => pen.symbol(signature.sign, left + 3.7 + i * keyStep, (KEY_PLACES[signature.sign][i] ?? 0) + (clef === 'bass' ? 1 : 0)));
    });
    let x = head;
    const open = staves.map((): OpenTies => new Map());
    const bars = group.map(({ id, number, width: least, staves: written, times, shares }) => {
      const start = x;
      const wide = least * stretch;
      x += wide;
      const at = (tick: number) => {
        const time = times.get(tick);
        return start + (time?.x ?? 0) + ((wide - least) * (time?.share ?? 0)) / shares;
      };
      const lead = number === 1 ? timeWidth(timeSignature) : 0;
      if (lead > 0) {
        const digits = (value: number, pen: Pen, y: number) => {
          const text = String(value);
          const digit = widthOf('digit0');
          [...text].forEach((one, i) => pen.symbol(`digit${one}` as SymbolName, start + 0.2 + (lead - 0.9 - text.length * digit) / 2 + i * digit, y));
        };
        for (const pen of pens) {
          digits(timeSignature.beats, pen, 1);
          digits(timeSignature.unit, pen, 3);
        }
      }
      written.forEach((bar, staff) => {
        const pen = pens[staff];
        const ties = open[staff];
        if (pen && ties) drawStaffBar(pen, bar, at, start + lead + (wide - lead) / 2, ties);
      });
      return { id, number, x: start * size, width: wide * size };
    });

    // The other halves are in the next row.
    pens.forEach((pen, staff) => {
      for (const { x: from, y, above } of open[staff]?.values() ?? []) pen.tie(from, Math.max(x - 0.15, from + 0.6), y, above);
    });

    const first = group[0]?.number ?? 1;
    const [upper] = pens;
    if (upper && first > 1) {
      const y = Math.min(-2, ...upper.shapes.map((shape) => (shape.kind === 'symbol' && shape.x < head ? shape.y + boxOf(shape.name)[1] - 0.8 : 0)));
      upper.text(left, y, String(first), 1.4);
    }
    // The staves stand as close as their notes allow.
    const tops: number[] = [];
    let bottom = MARGIN;
    pens.forEach((pen, staff) => {
      const before = tops.at(-1);
      const above = pens[staff - 1];
      const top = before === undefined || !above ? MARGIN - pen.top : before + Math.max(4 + STAFF_GAP, above.bottom - pen.top + 0.8);
      tops.push(top);
      bottom = top + pen.bottom + MARGIN;
    });
    const shapes = pens.flatMap((pen, staff) => pen.shapes.map((shape): Shape => moved(shape, tops[staff] ?? 0)));
    const [from, to] = [tops[0] ?? 0, (tops.at(-1) ?? 0) + 4];
    const total = x + LINE;
    for (const line of [...(staves.length > 1 ? [left] : []), ...bars.slice(1).map((bar) => bar.x / size), x]) shapes.push({ kind: 'box', x: line, y: from - LINE / 2, width: LINE, height: to - from + LINE });
    if (staves.length > 1) shapes.push({ kind: 'brace', x: 0, y: from, height: to - from });

    return {
      id: group[0]?.id ?? piano.id,
      bars,
      width: total * size,
      height: bottom * size,
      // Stretched rows may differ from the width by a rounding error.
      scale: Math.min(total * size > width + 1e-6 ? width / (total * size) : 1, bottom * size > maxHeight ? maxHeight / (bottom * size) : 1),
      rounded: group.filter((bar) => bar.rounded).map(({ number }) => number),
      staves: tops,
      shapes,
      size,
    };
  };
  for (const row of wrapOneByOne(measured(), Math.max(1, width / size - head - LINE))) yield drawRow(row);
  return undefined;
}

const moved = (shape: Shape, y: number): Shape => (shape.kind === 'beam' ? { ...shape, y1: shape.y1 + y, y2: shape.y2 + y } : { ...shape, y: shape.y + y });

/** Says which bars of a row can't be written exactly, or gives null when all can. */
export function roundedNote({ rounded }: SheetRow): string | null {
  const last = rounded.at(-1);
  if (last === undefined) return null;
  const bars = rounded.length === 1 ? `bar ${last}` : `bars ${rounded.slice(0, -1).join(', ')} and ${last}`;
  return `The rhythm of ${bars} is rounded in this picture.`;
}

export type SheetColors = {
  /** The notes, and all that belongs to them. */
  ink: string;
  /** The staff lines. */
  line: string;
  /** Names of notes, and numbers of bars. */
  name: string;
};

const unit = (value: number) => Math.round(value * UNITS);

/** The outline of a tie, thick in its middle. */
function tiePath({ x1, x2, y, up }: Extract<Shape, { kind: 'tie' }>): string {
  const wide = Math.max(0.6, x2 - x1);
  const high = Math.min(0.85, 0.35 + wide * 0.08);
  const [a, b] = [unit(x1), unit(x1 + wide)];
  const [near, far] = [unit(x1 + wide * 0.25), unit(x1 + wide * 0.75)];
  // Both edges, the upper one first, so that all outlines turn the same way.
  const [top, bottom] = (up ? [-high - 0.22, -high] : [high, high + 0.22]).map((edge) => unit(y + edge * 1.2));
  return `M${a} ${unit(y)}C${near} ${top} ${far} ${top} ${b} ${unit(y)}C${far} ${bottom} ${near} ${bottom} ${a} ${unit(y)}z`;
}

/** Draws a row. Everything of one colour is one path, so that long pieces stay quick. */
export function drawSheetRow({ width, height, size, shapes, staves }: SheetRow, colors: SheetColors): Drawing {
  const [wide, high] = [unit(width / size), unit(height / size)];
  const start = shapes.some(({ kind }) => kind === 'brace') ? unit(1.3) : unit(0.1);
  const [symbols, solid, texts]: [string[], string[], string[]] = [[], [], []];
  for (const shape of shapes) {
    if (shape.kind === 'symbol') symbols.push(`M${unit(shape.x)} ${unit(shape.y)}${SYMBOLS[shape.name].path}`);
    else if (shape.kind === 'box') {
      const [w, h] = [unit(shape.width), unit(shape.height)];
      solid.push(`M${unit(shape.x)} ${unit(shape.y)}h${w}v${h}h${-w}z`);
    } else if (shape.kind === 'beam') solid.push(`M${unit(shape.x1)} ${unit(shape.y1)}L${unit(shape.x2)} ${unit(shape.y2)}v${unit(BEAM)}L${unit(shape.x1)} ${unit(shape.y1 + BEAM)}z`);
    else if (shape.kind === 'dot') {
      const r = unit(DOT);
      solid.push(`M${unit(shape.x) - r} ${unit(shape.y)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0z`);
    } else if (shape.kind === 'tie') solid.push(tiePath(shape));
    else if (shape.kind === 'text')
      texts.push(`<text x="${unit(shape.x)}" y="${unit(shape.y + shape.size * 0.36)}" font-size="${unit(shape.size)}" font-family="sans-serif" text-anchor="${shape.middle ? 'middle' : 'start'}" fill="${colors.name}">${shape.text}</text>`);
    else {
      const grow = (shape.height * UNITS) / 997;
      texts.push(`<path transform="translate(${unit(shape.x)} ${unit(shape.y + shape.height)}) scale(${grow.toFixed(3)})" fill="${colors.ink}" d="M0 0${SYMBOLS.brace.path}"/>`);
    }
  }
  const lines = staves.flatMap((top) => [0, 1, 2, 3, 4].map((i) => `M${start} ${unit(top + i - LINE / 2)}h${wide - start}v${unit(LINE)}h${start - wide}z`));
  const path = (parts: string[], fill: string) => `<path fill="${fill}" d="${parts.join('')}"/>`;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${high}">${path(lines, colors.line)}${path(solid, colors.ink)}${path(symbols, colors.ink)}${texts.join('')}</svg>`,
    ratio: wide / high,
  };
}
