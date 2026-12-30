// Reads MIDI files. See "Music files" in PLAN.md.
import { strFromU8 } from 'fflate';

import { meterOf } from '@/music/rhythm';
import { ticksPerMeasure, TICKS_PER_QUARTER, type TimeSignature } from '@/song/schema';

import { count, FileProblem, MAJOR, MINOR, MOST_BARS, SPEED_CHANGES, type Rounding, type Score, type ScoreBar, type ScoreNote, type ScorePart } from './score';

const DRUMS = 9;
/** A 1/64 note, in ticks. Nobody hears or reads a smaller move. */
const SMALL = TICKS_PER_QUARTER / 16;
/** At most this far away, a note counts as exact. Files round their times too. */
const EXACT = 2;
/** The kinds of instruments, eight sounds each. */
const FAMILIES = ['Piano', 'Bells', 'Organ', 'Guitar', 'Bass', 'Strings', 'Ensemble', 'Brass', 'Reed', 'Pipe', 'Synth lead', 'Synth pad', 'Synth effects', 'Ethnic', 'Percussion', 'Sound effects'];

/** What programs write where the title should be. */
const NO_TITLE = /^((untitled|tempo|conductor|control|master)\b.*|(piano|track|right|left|rh|lh|hand|staff|[ :\d])+)$/i;

type Track = {
  name: string;
  /** By channel. The times are ticks of the file. */
  notes: Map<number, ScoreNote[]>;
  programs: Map<number, number>;
};
type Change<T> = { at: number; value: T };
type Midi = { division: number; format: number; tracks: Track[]; tempos: Change<number>[]; times: Change<TimeSignature>[]; key: string | null; words: number };

const damaged = () => new FileProblem('The file is damaged: it ends too early.');

/** Goes through bytes from left to right. */
class Reader {
  constructor(
    private readonly bytes: Uint8Array,
    public at: number,
    readonly end: number,
  ) {}
  byte(): number {
    if (this.at >= this.end) throw damaged();
    return this.bytes[this.at++] ?? 0;
  }
  number(length: number): number {
    let value = 0;
    for (let i = 0; i < length; i++) value = value * 256 + this.byte();
    return value;
  }
  /** Seven bits in each byte, and the eighth one says that more follow. */
  variable(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = this.byte();
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    throw new FileProblem('The file is damaged: a time in it has no end.');
  }
  take(length: number): Uint8Array {
    if (this.at + length > this.end) throw damaged();
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }
}

/** Most programs write UTF-8, and old ones Latin letters. */
function textOf(bytes: Uint8Array): string {
  const text = strFromU8(bytes);
  return (text.includes('\uFFFD') ? strFromU8(bytes, true) : text).replace(/[\s\0]+/g, ' ').trim();
}

/** Only what the app can store. The bars have to be right, so 4/32 becomes 2/16. */
function timeOf(beats: number, power: number): TimeSignature | null {
  let unit = 2 ** power;
  while (unit > 16 && beats % 2 === 0) [beats, unit] = [beats / 2, unit / 2];
  return beats >= 1 && beats <= 32 && unit <= 16 ? { beats, unit: unit as TimeSignature['unit'] } : null;
}

function readTrack(from: Reader, midi: Midi): Track {
  const track: Track = { name: '', notes: new Map(), programs: new Map() };
  /** The keys that are down, by channel and key, oldest first. */
  const down = new Map<number, ScoreNote[]>();
  /** When each key was let go for the last time. */
  const released = new Map<number, number>();
  let [now, status] = [0, 0];
  while (from.at < from.end) {
    now += from.variable();
    let data = from.byte();
    if (data >= 128) {
      status = data;
      if (status < 0xf0) data = from.byte();
    } else if (status < 128 || status >= 0xf0) throw new FileProblem('The file is damaged: a track in it makes no sense.');
    if (status === 0xff) {
      const type = from.byte();
      const bytes = from.take(from.variable());
      const [a = 0, b = 0, c = 0] = bytes;
      if (type === 0x2f) break;
      if (type === 0x03) track.name ||= textOf(bytes);
      else if (type === 0x05) midi.words++;
      else if (type === 0x51 && bytes.length === 3 && a * 65536 + b * 256 + c > 0) midi.tempos.push({ at: now, value: 60_000_000 / (a * 65536 + b * 256 + c) });
      else if (type === 0x58 && bytes.length >= 2) {
        const value = timeOf(a, b);
        if (value) midi.times.push({ at: now, value });
      } else if (type === 0x59 && bytes.length === 2) midi.key ??= (b === 1 ? MINOR : MAJOR)[((a + 128) % 256) - 128 + 7] ?? null;
    } else if (status >= 0xf0) from.take(from.variable());
    else {
      const [kind, channel] = [status >> 4, status & 15];
      const second = kind === 0xc || kind === 0xd ? 0 : from.byte();
      const line = channel * 128 + data;
      if (kind === 0xc && !track.programs.has(channel)) track.programs.set(channel, data);
      else if (kind === 0x9 && second > 0) {
        const note: ScoreNote = { start: now, end: -1, midi: data & 127 };
        const own = track.notes.get(channel);
        if (own) own.push(note);
        else track.notes.set(channel, [note]);
        down.set(line, [...(down.get(line) ?? []), note]);
      } else if (kind === 0x8 || kind === 0x9) {
        const [first, ...others] = down.get(line) ?? [];
        if (first) first.end = now;
        down.set(line, others);
        released.set(line, now);
      }
    }
  }
  // A key that is never let go ends with its last release, or with the track.
  for (const [line, notes] of down)
    for (const note of notes) {
      const last = released.get(line) ?? 0;
      note.end = last > note.start ? last : now;
    }
  return track;
}

function readChunks(bytes: Uint8Array): Midi {
  const file = new Reader(bytes, 0, bytes.length);
  const nameOf = (chunk: Uint8Array) => strFromU8(chunk, true);
  let name = nameOf(file.take(4));
  if (name === 'RIFF') {
    // MIDI in an envelope, as some Windows programs write it.
    file.take(8);
    for (name = nameOf(file.take(4)); name !== 'data'; name = nameOf(file.take(4))) {
      const [a = 0, b = 0, c = 0, d = 0] = file.take(4);
      const length = a + b * 256 + c * 65536 + d * 16777216;
      file.take(length + (length % 2));
    }
    file.take(4);
    name = nameOf(file.take(4));
  }
  if (name !== 'MThd') throw new FileProblem('The file is damaged: it has no beginning.');
  const header = file.number(4);
  const [format, tracks, division] = [file.number(2), file.number(2), file.number(2)];
  file.take(Math.max(0, header - 6));
  if (format > 1) throw new FileProblem('This MIDI file holds several separate pieces, which the app can\'t open.');
  if (division >= 0x8000 || division === 0) throw new FileProblem('This MIDI file counts in film frames and not in beats, so the app can\'t find the bars.');
  const midi: Midi = { division, format, tracks: [], tempos: [], times: [], key: null, words: 0 };
  while (midi.tracks.length < tracks) {
    const kind = nameOf(file.take(4));
    const length = file.number(4);
    const start = file.at;
    file.take(length);
    if (kind === 'MTrk') midi.tracks.push(readTrack(new Reader(bytes, start, start + length), midi));
  }
  return midi;
}

/** Bars with the same time signature, from a time in the file to its place in the song. Both in ticks of the app. */
type Stretch = { from: number; to: number; timeSignature: TimeSignature };
/** The same with its beats. The first bar may begin before `to`, when it is an upbeat. */
type Beats = { to: number; firstBar: number; meter: ReturnType<typeof meterOf> };

function stretchesOf(times: readonly Change<TimeSignature>[]): Stretch[] {
  const stretches: Stretch[] = [];
  const sorted = times.toSorted((a, b) => a.at - b.at);
  for (const { at, value } of sorted[0]?.at === 0 ? sorted : [{ at: 0, value: { beats: 4, unit: 4 } as TimeSignature }, ...sorted]) {
    const before = stretches.at(-1);
    if (before && before.from === at) before.timeSignature = value;
    else if (before) {
      const [length, bar, next] = [at - before.from, ticksPerMeasure(before.timeSignature), ticksPerMeasure(value)];
      const upbeat = stretches.length === 1 && length <= bar + 1 && length < next - 1;
      if (upbeat) {
        before.timeSignature = value;
        before.to = next - length;
      }
      stretches.push({ from: at, to: upbeat ? next : before.to + Math.ceil(length / bar - 0.01) * bar, timeSignature: value });
    } else stretches.push({ from: at, to: 0, timeSignature: value });
  }
  return stretches;
}

type Beat = { start: number; length: number; triplets: boolean };

/** Beats begin at 1/16 notes, so all times from one to the next have the same beat. */
const SIXTEENTH = TICKS_PER_QUARTER / 4;

/** Finds the beat of the song that a time belongs to. */
function beatFinder(stretches: readonly Beats[]): (time: number) => Beat {
  const known = new Map<number, Beat>();
  return (time) => {
    const place = Math.floor(time / SIXTEENTH);
    const beat = known.get(place) ?? findBeat(stretches, time);
    known.set(place, beat);
    return beat;
  };
}

function findBeat(stretches: readonly Beats[], time: number): Beat {
  const stretch = stretches.findLast(({ to }) => to <= time) ?? stretches[0];
  if (!stretch) throw new Error('There is always a time signature.');
  const { firstBar, meter } = stretch;
  const barStart = firstBar + Math.floor((time - firstBar) / meter.length) * meter.length;
  const beat = meter.beats.findLast(({ start }) => barStart + start <= time) ?? { start: 0, end: meter.length };
  return { start: barStart + beat.start, length: beat.end - beat.start, triplets: !meter.threes };
}

const nearest = (time: number, { start, length }: Beat, step: number) => Math.min(start + length, start + Math.round((time - start) / step) * step);

/** Rounds the notes of one part, which all count in ticks of the song. */
function round(notes: readonly ScoreNote[], beatAt: (time: number) => Beat, { shortest, triplets }: Rounding) {
  const straight = (TICKS_PER_QUARTER * 4) / shortest;
  const steps = new Map<number, number>();
  const stepIn = (beat: Beat) => steps.get(beat.start) ?? straight;
  if (triplets) {
    const inBeats = new Map<number, { beat: Beat; times: number[] }>();
    for (const { start } of notes) {
      const beat = beatAt(start);
      const one = inBeats.get(beat.start) ?? { beat, times: [] };
      one.times.push(start);
      inBeats.set(beat.start, one);
    }
    for (const { beat, times } of inBeats.values()) {
      if (!beat.triplets) continue;
      const error = (step: number) => times.reduce((sum, time) => sum + Math.abs(nearest(time, beat, step) - time), 0) / times.length;
      // A finer grid is nearer to anything, so it has to be better by more.
      const third = beat.length / 3;
      if (error(third) < error(straight) / 2 && error(straight) > SMALL / 4) steps.set(beat.start, third);
      else if (shortest > 8 && error(third / 2) < error(straight) / 3 && error(straight) > SMALL / 4) steps.set(beat.start, third / 2);
    }
  }
  const rounded = (time: number) => {
    const beat = beatAt(time);
    return Math.round(nearest(time, beat, stepIn(beat)));
  };
  const starts = [...new Set(notes.map(({ start }) => start))].sort((a, b) => a - b);
  let next = 0;
  let [moved, evened, farthest, exact] = [0, 0, 0, 0];
  const found = new Map<string, ScoreNote>();
  for (const { start, end, midi } of notes.toSorted((a, b) => a.start - b.start)) {
    const from = rounded(start);
    const by = Math.abs(from - start);
    farthest = Math.max(farthest, by);
    if (by <= EXACT) exact++;
    if (by > SMALL + 0.5) moved++;
    else if (by > 0.5) evened++;
    while ((starts[next] ?? Infinity) <= start) next++;
    // The next note of the part after this one ends, or the next beat, when it is near.
    const gap = Math.min((end - start) / 8, TICKS_PER_QUARTER / 2);
    let follower = next;
    while ((starts[follower] ?? Infinity) < end - SMALL) follower++;
    const after = starts[follower] ?? Infinity;
    const beat = beatAt(end);
    const beatEnd = beat.start + beat.length;
    const until = Math.abs(after - end) <= Math.max(gap, SMALL) ? rounded(after) : beatEnd - end <= Math.min(gap, end - beat.start) ? beatEnd : rounded(end);
    const least = stepIn(beatAt(from));
    const note = { start: from, end: Math.round(Math.max(until, from + Math.min(least, straight))), midi };
    const same = found.get(`${from} ${midi}`);
    if (same) same.end = Math.max(same.end, note.end);
    else found.set(`${from} ${midi}`, note);
  }
  return { notes: [...found.values()], moved, evened, farthest, exact, joined: notes.length - found.size };
}

/** The rounding that changes the least, without making the rhythm harder to read than it is. */
function suggestRounding(parts: readonly ScorePart[], beatAt: (time: number) => Beat): Rounding {
  const total = parts.reduce((sum, { notes }) => sum + notes.length, 0);
  let best: { rounding: Rounding; exact: number } = { rounding: { shortest: 16, triplets: false }, exact: total * 0.9 };
  for (const shortest of [8, 16, 32] as const)
    for (const triplets of [false, true]) {
      const rounded = parts.map(({ notes }) => round(notes, beatAt, { shortest, triplets }));
      if (rounded.every(({ farthest }) => farthest <= (shortest === 32 ? SMALL / 2 : SMALL) + 0.5)) return { shortest, triplets };
      const exact = rounded.reduce((sum, one) => sum + one.exact, 0);
      if (exact > best.exact) best = { rounding: { shortest, triplets }, exact };
    }
  return best.rounding;
}

export type OpenMidi = { rounding: Rounding; score: (rounding: Rounding) => Score };

export function readMidi(bytes: Uint8Array): OpenMidi {
  const midi = readChunks(bytes);
  const scale = TICKS_PER_QUARTER / midi.division;
  const scaled = <T>(changes: readonly Change<T>[]) => changes.map(({ at, value }) => ({ at: at * scale, value }));
  const stretches = stretchesOf(scaled(midi.times));
  const beats = stretches.map(({ to, timeSignature }): Beats => {
    const meter = meterOf(timeSignature);
    return { to, firstBar: to < meter.length ? 0 : to, meter };
  });
  const beatAt = beatFinder(beats);
  const inStretch = (stretch: Stretch | undefined, time: number) => (stretch ? stretch.to + time - stretch.from : time);
  const place = (time: number) => inStretch(stretches.findLast(({ from }) => from <= time + 0.5) ?? stretches[0], time);
  /** An end at a new time signature still belongs to the bar before, which may get a rest there. */
  const placeEnd = (time: number) => inStretch(stretches.findLast(({ from }) => from < time - 0.5) ?? stretches[0], time);

  let drums = 0;
  // Some programs say only once which instrument a channel has.
  const programOf = new Map(midi.tracks.toReversed().flatMap(({ programs }) => [...programs]));
  const parts: ScorePart[] = midi.tracks.flatMap(({ name, notes, programs }, track) =>
    [...notes].flatMap(([channel, own]): ScorePart[] => {
      if (channel === DRUMS) {
        drums += own.length;
        return [];
      }
      const program = programs.get(channel) ?? programOf.get(channel);
      const family = program === undefined ? undefined : FAMILIES[program >> 3];
      // The name of the only track is that of the piece.
      const called = midi.format === 1 ? name : '';
      return [
        {
          id: `${track} ${channel}`,
          name: [called || (midi.tracks.length > 1 ? `Track ${track + 1}` : 'Notes'), !called && family, notes.size > 1 && `channel ${channel + 1}`].filter(Boolean).join(', '),
          instrument: `${called} ${channel} ${program}`,
          notes: own.map(({ start, end, midi: key }) => ({ start: place(start * scale), end: placeEnd(end * scale), midi: key })),
        },
      ];
    }),
  );
  if (parts.length === 0) throw new FileProblem(drums > 0 ? 'The file has only drums.' : 'The file has no notes.');
  const middle = ({ notes }: ScorePart) => notes.reduce((sum, { midi: key }) => sum + key, 0) / notes.length;
  if (parts.length === 2) for (const part of parts) part.instrument = 'both';
  const ordered = [...new Set(parts.map(({ instrument }) => instrument))].flatMap((instrument) => {
    const same = parts.filter((part) => part.instrument === instrument);
    return same.length === 2 ? same.sort((a, b) => middle(b) - middle(a)) : same;
  });
  const names = ordered.map(({ name }) => name);
  const named = ordered.map((part) => (names.filter((name) => name === part.name).length > 1 ? { ...part, name: `${part.name}, track ${Number(part.id.split(' ')[0]) + 1}` } : part));

  const [first] = midi.tracks;
  const title = first && first.name !== '' && (midi.format === 0 || first.notes.size === 0) && !NO_TITLE.test(first.name) ? first.name : null;
  const beginning = Math.min(...parts.flatMap(({ notes }) => notes.map(({ start }) => start)));
  const tempos = scaled(midi.tempos).sort((a, b) => a.at - b.at);
  const bpm = (tempos.findLast(({ at }) => place(at) <= beginning + 1) ?? tempos[0])?.value ?? null;
  const speeds = new Set(tempos.map(({ value }) => Math.round(value)));

  const score = (rounding: Rounding): Score => {
    const rounded = named.map(({ notes }) => round(notes, beatAt, rounding));
    const sum = (what: 'moved' | 'evened' | 'joined') => rounded.reduce((all, one) => all + one[what], 0);
    const end = rounded.reduce((last, { notes }) => notes.reduce((max, note) => Math.max(max, note.end), last), 0);
    const bars: ScoreBar[] = [];
    stretches.forEach(({ timeSignature }, i) => {
      const { firstBar, meter } = beats[i] ?? { firstBar: Infinity, meter: { length: 1 } };
      for (let time = firstBar; time < Math.min(end, stretches[i + 1]?.to ?? Infinity); time += meter.length) {
        bars.push({ timeSignature, label: null });
        if (bars.length > MOST_BARS) throw new FileProblem(`The file has more than ${MOST_BARS.toLocaleString('en')} bars.`);
      }
    });
    const [moved, evened, joined] = [sum('moved'), sum('evened'), sum('joined')];
    const notes = [
      ...(moved > 0 ? [`${count(moved, 'note')} started more than a 1/64 note away from ${moved === 1 ? 'its' : 'their'} new place.`] : []),
      ...(evened > 0 ? ['Small differences in the timing are evened out.'] : []),
      ...(joined > 0 ? [`${count(joined, 'note')} became one with another on the same key, because they came too close together.`] : []),
      ...(speeds.size > 1 ? [SPEED_CHANGES] : []),
      ...(drums > 0 ? [`Left out: ${count(drums, 'drum note')}.`] : []),
      ...(midi.words > 0 ? ['Left out: the words.'] : []),
    ];
    return { title, composer: null, key: midi.key, bpm, bars, parts: named.map((part, i) => ({ ...part, notes: rounded[i]?.notes ?? [] })), notes };
  };

  return { rounding: suggestRounding(named, beatAt), score };
}
