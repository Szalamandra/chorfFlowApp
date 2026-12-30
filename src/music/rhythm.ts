// Turns the notes of a hand in one bar into written notes and rests, with their voices, ties, groups and beams.
// See "Piano notes: as sheet music" in PLAN.md.
import { ticksPerMeasure, TICKS_PER_QUARTER, type TimeSignature } from '@/song/schema';

export type TimedNote = {
  id: string;
  tick: number;
  durationTicks: number;
  midi: number;
  /** Goes on from the bar before, or in the next bar. */
  from?: boolean;
  on?: boolean;
};
/** 1 is a whole note, 4 a quarter, and so on. */
export type NoteValue = 1 | 2 | 4 | 8 | 16 | 32;
/** Several equal parts instead of the usual 2, 4 or 8. */
export type Tuplet = { count: 3 | 5 | 6 | 7; tick: number; ticks: number };

/** A chord, a single note, or a rest when it has no notes. */
export type Written = {
  tick: number;
  ticks: number;
  value: NoteValue;
  dotted: boolean;
  tuplet: Tuplet | null;
  /** `begins` where the note starts to sound. `tied` when it goes on in the next written note of its voice, or in the next bar. */
  notes: { id: string; midi: number; begins: boolean; tied: boolean }[];
  /** Set where two voices sound together. */
  stem: 'up' | 'down' | null;
  /** Notes with the same number have one beam. */
  beam: number | null;
  /** The rest of a silent bar, which stands in its middle. */
  wholeBar: boolean;
};

export type WrittenBar = {
  /** One voice, or the upper and the lower one. The rests are in the first. */
  voices: Written[][];
  /** The rhythm fits no written one, so the picture is not exact. */
  rounded: boolean;
};

type Span = { start: number; end: number };
type Held = Span & { id: string; midi: number; from: boolean; on: boolean };
/** What sounds together from start to end. The notes themselves can begin earlier or last longer. */
type Chord = Span & { notes: Held[]; stem: Written['stem'] };
/** A part of a bar that is divided in the usual way, or into `count` equal parts of the value `part`. */
type Unit = Span & { count: 0 | Tuplet['count']; part: NoteValue };

const WHOLE = TICKS_PER_QUARTER * 4;
/** 1/32 is the shortest value. */
const SHORTEST = WHOLE / 32;
const VALUES: readonly NoteValue[] = [1, 2, 4, 8, 16, 32];

/* The time signature */

export type Meter = {
  length: number;
  /** The unit of the time signature. */
  step: number;
  /** What a beam joins, and what can be divided in another way. A beat of 2 or 1 has several. */
  beats: Span[];
  /** Beats of three units each, as in 6/8. */
  threes: boolean;
  /** How strong a time is. A higher number is stronger. */
  strength: (tick: number) => number;
  /** How far apart the times of a strength are. */
  distance: (strength: number) => number;
};

const BAR_LINE = 9;
const MIDDLE = 5;
const BEAT = 4;

export function meterOf(timeSignature: TimeSignature): Meter {
  const { beats: count, unit } = timeSignature;
  const length = ticksPerMeasure(timeSignature);
  const step = WHOLE / unit;
  /** The strength of a time inside of what `whole` ticks last, one less for each time they are halved. */
  const inside = (tick: number, whole: number, from: number) => {
    let strength = from;
    for (let size = whole; tick % size !== 0 && size > 1; size /= 2) strength--;
    return strength;
  };

  if (unit <= 4) {
    // The bar has a middle when it has 4 or 8 beats, or two or three groups of 3 beats.
    const group = count % 4 === 0 ? count / 2 : count % 3 === 0 && count > 3 ? 3 : 0;
    const size = Math.min(step, TICKS_PER_QUARTER);
    return {
      length,
      step,
      threes: false,
      beats: Array.from({ length: length / size }, (_, i) => ({ start: i * size, end: (i + 1) * size })),
      strength: (tick) => (tick % length === 0 ? BAR_LINE : group > 0 && tick % (group * step) === 0 ? MIDDLE : inside(tick, step, BEAT)),
      distance: (strength) => (strength >= MIDDLE ? group * step : step / 2 ** (BEAT - strength)),
    };
  }

  const threes = count % 3 === 0;
  const beats: Span[] = [];
  // 7/8 is 2 + 2 + 3.
  for (let left = count, start = 0; left > 0; ) {
    const size = threes || left === 3 ? 3 : Math.min(2, left);
    beats.push({ start, end: start + size * step });
    start += size * step;
    left -= size;
  }
  const starts = new Set(beats.map(({ start }) => start));
  return {
    length,
    step,
    threes,
    beats,
    strength: (tick) => (tick % length === 0 ? BAR_LINE : count === 12 && tick === length / 2 ? MIDDLE : starts.has(tick) ? BEAT : inside(tick, step, BEAT - 1)),
    distance: (strength) => (strength >= MIDDLE ? length / 2 : strength === BEAT ? step * (threes ? 3 : 2) : step / 2 ** (BEAT - 1 - strength)),
  };
}

/* Lengths */

/** The value that lasts exactly so long, or null. */
function valueOf(ticks: number): Pick<Written, 'value' | 'dotted'> | null {
  for (const value of VALUES) {
    if (ticks === WHOLE / value) return { value, dotted: false };
    if (value < 32 && ticks === (WHOLE / value) * 1.5) return { value, dotted: true };
  }
  return null;
}

/** Whether one written note, or one rest, can show this time without hiding a beat. */
function isClear({ start, end }: Span, { strength, distance, threes }: Meter, rest: boolean): boolean {
  const found = valueOf(end - start);
  if (!found) return false;
  const [first, last] = [strength(start), strength(end)];
  if (rest && found.dotted && !(threes && Math.min(first, last) >= BEAT)) return false;
  for (let tick = (Math.floor(start / SHORTEST) + 1) * SHORTEST; tick < end; tick += SHORTEST) {
    const here = strength(tick);
    if (rest ? here > first || here >= last : threes && here >= BEAT && Math.min(first, last) < BEAT) return false;
    if (rest || here <= Math.max(first, last)) continue;
    if (found.dotted || tick - start !== end - tick || end - start < distance(here)) return false;
  }
  return true;
}

/** Cuts a time into parts that can be written, as few as possible. */
function cutTime(span: Span, meter: Meter, rest: boolean): Span[] {
  const { start, end } = span;
  if (isClear(span, meter, rest) || end - start <= SHORTEST) return [span];
  let places: number[] = [];
  let strongest = -Infinity;
  for (let tick = (Math.floor(start / SHORTEST) + 1) * SHORTEST; tick < end; tick += SHORTEST) {
    const here = meter.strength(tick);
    if (here > strongest) [strongest, places] = [here, []];
    if (here === strongest) places.push(tick);
  }
  const at = (tick: number) => [...cutTime({ start, end: tick }, meter, rest), ...cutTime({ start: tick, end }, meter, rest)];
  const [first, last] = [places[0] ?? end, places.at(-1) ?? end];
  const late = at(last);
  // Very long bars have too many ways to try.
  if (first === last || end - start > WHOLE * 2) return late;
  const early = at(first);
  return early.length < late.length ? early : late;
}

const PARTS: Record<number, { shift: 1 | 2 | 4; dotted: boolean }> = {
  1: { shift: 1, dotted: false },
  2: { shift: 2, dotted: false },
  3: { shift: 2, dotted: true },
  4: { shift: 4, dotted: false },
  6: { shift: 4, dotted: true },
};

/* Dividing beats */

const sizeOf = ({ start, end, count }: Unit) => (end - start) / count;
/** The number of the part that begins here, or null when none does. A seventh of a beat is no whole number of ticks. */
function partAt(unit: Unit, tick: number): number | null {
  const part = Math.round((tick - unit.start) / sizeOf(unit));
  return Math.abs(unit.start + part * sizeOf(unit) - tick) < 1 ? part : null;
}
const partTick = (unit: Unit, part: number) => Math.round(unit.start + part * sizeOf(unit));

const isIn = ({ start, end }: Span, tick: number) => tick > start && tick < end;
const fits = (unit: Unit, points: readonly number[]) =>
  points.every((tick) => !isIn(unit, tick) || (unit.count === 0 ? tick % SHORTEST === 0 : partAt(unit, tick) !== null));

const usual = ({ start, end }: Span): Unit => ({ start, end, count: 0, part: 32 });
/** `count` parts, where `per` of them would usually fill the time. */
const divided = ({ start, end }: Span, count: Tuplet['count'], per: 2 | 4): Unit => ({ start, end, count, part: Math.min(32, (WHOLE / (end - start)) * per) as NoteValue });

/** The ways to divide a beat, the simplest first. `points` has the times that must be written. */
function divideBeat(beat: Span, points: readonly number[], { step, beats }: Meter): Unit[] | null {
  const within = points.filter((tick) => isIn(beat, tick));
  const first = (ways: Unit[][]) => ways.find((units) => units.every((unit) => fits(unit, within))) ?? null;
  const whole = first([[usual(beat)]]);
  if (whole) return whole;

  const splitInto = (parts: Span[]): Unit[] | null => {
    const ways = parts.map((part) => [usual(part), divided(part, 3, 2)].find((unit) => fits(unit, within)));
    return ways.includes(undefined) ? null : (ways as Unit[]);
  };
  if (beat.end - beat.start === step * 3 && beats.length > 0 && step < TICKS_PER_QUARTER)
    return splitInto([0, 1, 2].map((i) => ({ start: beat.start + i * step, end: beat.start + (i + 1) * step })));

  const three = first([[divided(beat, 3, 2)]]);
  if (three) return three;
  const middle = (beat.start + beat.end) / 2;
  const halves = within.includes(middle) ? splitInto([{ start: beat.start, end: middle }, { start: middle, end: beat.end }]) : null;
  return halves ?? first([[divided(beat, 6, 4)], [divided(beat, 5, 4)], [divided(beat, 7, 4)]]);
}

/** Divides a bar so that all these times can be written, or gives null when that isn't possible. */
function divideBar(points: readonly number[], meter: Meter): Unit[] | null {
  const { beats, length } = meter;
  const units: Unit[] = [];
  const pairs = !meter.threes && beats.length % 2 === 0 && beats.every(({ start, end }) => end - start === TICKS_PER_QUARTER);
  for (let i = 0; i < beats.length; i++) {
    const [beat, next] = [beats[i], beats[i + 1]];
    if (!beat) continue;
    if (pairs && i % 2 === 0 && next) {
      // Three equal parts of two beats.
      const both = divided({ start: beat.start, end: next.end }, 3, 2);
      if (points.some((tick) => isIn(both, tick)) && points.every((tick) => !isIn(both, tick) || partAt(both, tick) !== null)) {
        units.push(both);
        i++;
        continue;
      }
    }
    const parts = divideBeat(beat, points, meter);
    if (!parts) return null;
    units.push(...parts);
  }
  // Beats divided in the usual way belong together, so that a note can go on over several of them.
  const joined: Unit[] = [];
  for (const unit of units) {
    const last = joined.at(-1);
    if (last?.count === 0 && unit.count === 0) last.end = unit.end;
    else joined.push({ ...unit });
  }
  return joined.length > 0 ? joined : [usual({ start: 0, end: length })];
}

type Value = Pick<Written, 'tick' | 'ticks' | 'value' | 'dotted' | 'tuplet'>;

/** Writes a time as one or more values. */
function writeTime(span: Span, units: readonly Unit[], meter: Meter, rest: boolean): Value[] {
  return units.flatMap((unit): Value[] => {
    const [start, end] = [Math.max(span.start, unit.start), Math.min(span.end, unit.end)];
    if (start >= end) return [];
    if (unit.count === 0)
      return cutTime({ start, end }, meter, rest).map((part) => ({ tick: part.start, ticks: part.end - part.start, ...(valueOf(part.end - part.start) ?? { value: 32 as const, dotted: false }), tuplet: null }));
    const tuplet: Tuplet = { count: unit.count, tick: unit.start, ticks: unit.end - unit.start };
    const [from, to] = [partAt(unit, start) ?? 0, partAt(unit, end) ?? unit.count];
    // Five parts have no value of their own.
    const cuts = to - from === 5 ? [from, from % 2 === 0 ? from + 4 : from + 1, to] : [from, to];
    return cuts.slice(1).map((until, i) => {
      const begin = cuts[i] ?? from;
      const { shift, dotted } = PARTS[until - begin] ?? { shift: 1, dotted: false };
      return { tick: partTick(unit, begin), ticks: partTick(unit, until) - partTick(unit, begin), value: (unit.part / shift) as NoteValue, dotted, tuplet };
    });
  });
}

/* Voices */

const highest = ({ notes }: Chord) => Math.max(...notes.map(({ midi }) => midi));
const middle = ({ notes }: Chord) => notes.reduce((sum, { midi }) => sum + midi, 0) / notes.length;
const overlap = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

function chordsOf(notes: readonly Held[]): Chord[] {
  const chords = new Map<string, Chord>();
  for (const note of notes) {
    const key = `${note.start} ${note.end}`;
    const chord = chords.get(key);
    if (chord) chord.notes.push(note);
    else chords.set(key, { start: note.start, end: note.end, notes: [note], stem: null });
  }
  return [...chords.values()].sort((a, b) => a.start - b.start || highest(b) - highest(a));
}

/** One voice out of notes that sound at the same time in any way. It is cut wherever one of them starts or ends. */
function cutTogether(chords: readonly Chord[]): Chord[] {
  const notes = chords.flatMap((chord) => chord.notes);
  const points = [...new Set(notes.flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b);
  return points.slice(1).flatMap((end, i): Chord[] => {
    const start = points[i] ?? 0;
    const sounding = notes.filter((note) => overlap(note, { start, end }));
    return sounding.length > 0 ? [{ start, end, notes: sounding, stem: null }] : [];
  });
}

/** Puts chords that overlap into an upper and a lower voice. */
function twoVoices(chords: readonly Chord[]): [Chord[], Chord[]] {
  let voices: [Chord[], Chord[]] = [[], []];
  const free = (voice: Chord[], { start }: Chord) => (voice.at(-1)?.end ?? 0) <= start;
  let enough = true;
  for (const chord of chords) {
    const voice = voices.find((other) => free(other, chord));
    if (voice) voice.push(chord);
    else enough = false;
  }
  if (enough) {
    // The voice that is higher where both sound is the upper one.
    let higher = 0;
    for (const a of voices[0]) for (const b of voices[1]) if (overlap(a, b)) higher += Math.sign(middle(a) - middle(b));
    if (higher < 0) voices = [voices[1], voices[0]];
    return voices;
  }
  const upper: Chord[] = [];
  for (const chord of chords.toSorted((a, b) => highest(b) - highest(a))) if (!upper.some((other) => overlap(other, chord))) upper.push(chord);
  return [upper.sort((a, b) => a.start - b.start), cutTogether(chords.filter((chord) => !upper.includes(chord)))];
}

function voicesOf(notes: readonly Held[]): [Chord[], Chord[]] {
  const [upper, lower]: [Chord[], Chord[]] = [[], []];
  // Chords that hang together through the time they share.
  let group: Chord[] = [];
  const close = () => {
    if (group.length < 2) upper.push(...group);
    else {
      const [above, below] = twoVoices(group);
      upper.push(...above.map((chord) => ({ ...chord, stem: 'up' as const })));
      lower.push(...below.map((chord) => ({ ...chord, stem: 'down' as const })));
    }
    group = [];
  };
  let end = 0;
  for (const chord of chordsOf(notes)) {
    if (chord.start >= end) close();
    group.push(chord);
    end = Math.max(end, chord.end);
  }
  close();
  return [upper, lower];
}

/** The times when no note sounds. */
function silences(notes: readonly Held[], length: number): Span[] {
  const found: Span[] = [];
  let end = 0;
  for (const note of notes.toSorted((a, b) => a.start - b.start)) {
    if (note.start > end) found.push({ start: end, end: note.start });
    end = Math.max(end, note.end);
  }
  if (end < length) found.push({ start: end, end: length });
  return found;
}

/* Rounding */

/** Moves the times to the nearest ones that can be written. */
function round(notes: readonly Held[], meter: Meter): Held[] {
  const points = notes.flatMap(({ start, end }) => [start, end]);
  const places = [0];
  for (const beat of meter.beats) {
    const ways = [usual(beat), ...(beat.end - beat.start === TICKS_PER_QUARTER ? [divided(beat, 3, 2), divided(beat, 6, 4)] : [])].map((unit) => {
      const size = unit.count === 0 ? SHORTEST : sizeOf(unit);
      return Array.from({ length: (unit.end - unit.start) / size }, (_, i) => unit.start + (i + 1) * size);
    });
    const error = (way: number[]) => points.reduce((sum, tick) => sum + (isIn(beat, tick) ? Math.min(tick - beat.start, ...way.map((place) => Math.abs(place - tick))) : 0), 0);
    places.push(...(ways.toSorted((a, b) => error(a) - error(b))[0] ?? []));
  }
  const nearest = (tick: number) => places.reduce((best, _, i) => (Math.abs((places[i] ?? 0) - tick) < Math.abs((places[best] ?? 0) - tick) ? i : best), 0);
  const moved = notes.map((note) => {
    // Every note keeps at least the shortest length there.
    const start = Math.min(nearest(note.start), places.length - 2);
    const end = Math.max(start + 1, nearest(note.end));
    return { ...note, start: places[start] ?? 0, end: places[end] ?? meter.length };
  });
  // A key still sounds only once at a time.
  return moved.flatMap((note) => {
    const later = moved.filter((other) => other !== note && other.midi === note.midi && other.start >= note.start && overlap(note, other));
    if (later.some((other) => other.start === note.start && (other.end > note.end || (other.end === note.end && other.id > note.id)))) return [];
    return [{ ...note, end: Math.min(note.end, ...later.filter((other) => other.start > note.start).map((other) => other.start)) }];
  });
}

/* Beams */

/** Joins neighbouring short notes within a beat. */
function addBeams(items: Written[], { beats, step, length }: Meter, from: number): number {
  let next = from;
  const join = (group: Written[]) => {
    if (group.length < 2) return;
    for (const item of group) item.beam = next;
    next++;
  };
  /** Longer groups with nothing but eighths: a bar of 2/4 or 3/4, or half a bar of 4/4. */
  const long = step !== TICKS_PER_QUARTER ? 0 : beats.length % 4 === 0 ? TICKS_PER_QUARTER * 2 : beats.length <= 3 ? length : 0;
  const plain = (start: number) => {
    const inside = items.filter(({ tick }) => tick >= start && tick < start + long);
    return inside.length === long / (WHOLE / 8) && inside.every(({ value, dotted, tuplet, notes }) => value === 8 && !dotted && !tuplet && notes.length > 0);
  };
  const spans = [...beats];
  for (let start = 0; long > 0 && start < length; start += long)
    if (plain(start)) spans.splice(spans.findIndex((beat) => beat.start === start), long / TICKS_PER_QUARTER, { start, end: start + long });

  for (const { start, end } of spans) {
    let group: Written[] = [];
    for (const item of items) {
      if (item.tick < start || item.tick >= end) continue;
      const last = group.at(-1);
      const joins = item.notes.length > 0 && item.value >= 8;
      if (!joins || (last && (last.tick + last.ticks !== item.tick || last.stem !== item.stem))) {
        join(group);
        group = [];
      }
      if (joins) group.push(item);
    }
    join(group);
  }
  return next;
}

/** Writes the notes of one hand in one bar. */
export function writeBar(notes: readonly TimedNote[], timeSignature: TimeSignature): WrittenBar {
  const meter = meterOf(timeSignature);
  const { length } = meter;
  if (notes.length === 0)
    return { voices: [[{ tick: 0, ticks: length, value: 1, dotted: false, tuplet: null, notes: [], stem: null, beam: null, wholeBar: true }]], rounded: false };

  const pointsOf = (spans: readonly Span[]) => [...new Set(spans.flatMap(({ start, end }) => [start, end]))];
  let held: Held[] = notes.map(({ id, midi, tick, durationTicks, from = false, on = false }) => ({ id, midi, start: tick, end: tick + durationTicks, from, on }));
  let voices = voicesOf(held).filter((voice, i) => i === 0 || voice.length > 0);
  let units = voices.map((voice) => divideBar(pointsOf(voice), meter));
  const rounded = units.includes(null);
  if (rounded) {
    held = round(held, meter);
    voices = voicesOf(held).filter((voice, i) => i === 0 || voice.length > 0);
    units = voices.map((voice) => divideBar(pointsOf(voice), meter));
  }
  const divisions = units.map((found) => found ?? [usual({ start: 0, end: length })]);

  const written = voices.map((voice, i) =>
    voice.flatMap((chord) =>
      writeTime(chord, divisions[i] ?? [], meter, false).map(
        (part): Written => ({
          ...part,
          notes: chord.notes.map(({ id, midi, start, end, from, on }) => ({ id, midi, begins: start === part.tick && !from, tied: on || end > part.tick + part.ticks })).sort((a, b) => a.midi - b.midi),
          stem: chord.stem,
          beam: null,
          wholeBar: false,
        }),
      ),
    ),
  );
  const rests = silences(held, length).flatMap((silence) => {
    const own = divisions.find((parts) => parts.every((unit) => fits(unit, [silence.start, silence.end]))) ?? divideBar(pointsOf([silence]), meter) ?? divisions[0] ?? [];
    return writeTime(silence, own, meter, true).map((part): Written => ({ ...part, notes: [], stem: null, beam: null, wholeBar: false }));
  });
  written[0] = [...(written[0] ?? []), ...rests].sort((a, b) => a.tick - b.tick);
  let beam = 1;
  for (const voice of written) beam = addBeams(voice, meter, beam);
  return { voices: written, rounded };
}
