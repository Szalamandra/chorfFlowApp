// What a music file has, whatever its format, and how it becomes piano notes. See "Music files" in PLAN.md.
import type { Hand } from '@/song/edit-piano';
import { dropLooseHolds } from '@/song/held-notes';
import { ticksPerMeasure, type PianoBlock, type Section, type TimeSignature } from '@/song/schema';

/** A note at its time in the whole piece, in ticks. */
export type ScoreNote = { start: number; end: number; midi: number };
export type ScorePart = {
  id: string;
  /** Such as "Piano, upper staff". */
  name: string;
  /** Parts with the same instrument belong together. */
  instrument: string;
  notes: ScoreNote[];
};
/** A bar as long as its time signature. */
export type ScoreBar = { timeSignature: TimeSignature; label: string | null };
export type Score = {
  title: string | null;
  composer: string | null;
  key: string | null;
  bpm: number | null;
  bars: ScoreBar[];
  /** Only those with notes. */
  parts: ScorePart[];
  /** What was left out or simplified, in sentences. */
  notes: string[];
};

/** A file that can't be used, with the reason. */
export class FileProblem extends Error {}

/** How a file without a written rhythm is rounded. See "Music files" in PLAN.md. */
export type Rounding = { shortest: 8 | 16 | 32; triplets: boolean };

export const SPEED_CHANGES = 'The speed changes in the file. The song keeps the first one.';
/** From seven flats to seven sharps. */
export const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
export const MINOR = ['Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'];

export const MOST_BARS = 2000;
export const MIDDLE_C = 60;

/** Such as "1 grace note" or "3 grace notes". */
export const count = (number: number, what: string) => `${number.toLocaleString('en')} ${what}${number === 1 ? '' : 's'}`;

export type PartChoice = Hand | 'split' | 'out';
export type Choices = Record<string, PartChoice>;

const RIGHT = /\b(right|r\.? ?h|rechts|rechte|jobb|upper|up)\b/i;
const LEFT = /\b(left|l\.? ?h|links|linke|bal|lower|down)\b/i;
const PIANO = /piano|pno|klavier|clavier|flügel|zongora|keyboard|cembalo|harpsichord|csembaló/i;

/** Which hands the app suggests. */
export function suggestHands(parts: readonly ScorePart[]): Choices {
  const choices: Choices = Object.fromEntries(parts.map(({ id }) => [id, 'out']));
  const pairs = parts.flatMap((part): [ScorePart, ScorePart][] => {
    const [upper, lower, ...others] = parts.filter(({ instrument }) => instrument === part.instrument);
    if (upper === part && lower && others.length === 0) return [[upper, lower]];
    const left = RIGHT.test(part.name) && parts.find((other) => LEFT.test(other.name) && other.name.replace(LEFT, '') === part.name.replace(RIGHT, ''));
    return left ? [[part, left]] : [];
  });
  const isPiano = ({ name }: ScorePart) => PIANO.test(name);
  const [upper, lower] = pairs.find(([part]) => isPiano(part)) ?? pairs[0] ?? [];
  const first = parts.find(isPiano) ?? parts[0];
  if (!first) return choices;
  if (upper && lower) return { ...choices, [upper.id]: 'R', [lower.id]: 'L' };
  const [low, high] = [first.notes.some(({ midi }) => midi < MIDDLE_C), first.notes.some(({ midi }) => midi >= MIDDLE_C)];
  return { ...choices, [first.id]: low && high ? 'split' : low ? 'L' : 'R' };
}

type Played = ScoreNote & { hand: Hand };

/** Every key sounds only once at a time. */
function untangle(notes: readonly Played[]): Played[] {
  const last = new Map<number, Played>();
  const kept: Played[] = [];
  for (const note of notes.toSorted((a, b) => a.start - b.start || b.end - a.end)) {
    const before = last.get(note.midi);
    if (before && before.start === note.start) continue;
    if (before && before.end > note.start) before.end = note.start;
    const own = { ...note };
    last.set(note.midi, own);
    kept.push(own);
  }
  return kept;
}

/** The chosen parts as sections of a song, with what had to be changed for that. */
export function toSections({ bars, parts }: Pick<Score, 'bars' | 'parts'>, choices: Choices, newId: () => string): { sections: Section[]; notes: string[] } {
  const played = untangle(
    parts.flatMap(({ id, notes }): Played[] => {
      const choice = choices[id] ?? 'out';
      return choice === 'out' ? [] : notes.map((note) => ({ ...note, hand: choice === 'split' ? (note.midi >= MIDDLE_C ? 'R' : 'L') : choice }));
    }),
  );
  const sections: Section[] = [];
  const blocks: PianoBlock[] = [];
  let [time, next, cut] = [0, 0, 0];
  /** The notes that still sound when a bar begins. */
  let sounding: Played[] = [];
  bars.forEach((bar, i) => {
    const length = ticksPerMeasure(bar.timeSignature);
    const before = bars[i - 1];
    const isNew = !before || bar.label !== null || before.timeSignature.beats !== bar.timeSignature.beats || before.timeSignature.unit !== bar.timeSignature.unit;
    if (isNew) {
      const block: PianoBlock = { type: 'piano', id: newId(), timeSignature: bar.timeSignature, measures: [] };
      blocks.push(block);
      if (bar.label !== null || sections.length === 0) sections.push({ id: newId(), label: bar.label ?? '', blocks: [block] });
      else sections.at(-1)?.blocks.push(block);
      if (before) cut += sounding.length;
    }
    const end = time + length;
    for (let note = played[next]; note && note.start < end; note = played[++next]) sounding.push(note);
    blocks.at(-1)?.measures.push({
      id: newId(),
      notes: sounding
        .map(({ start, end: until, midi, hand }): PianoBlock['measures'][number]['notes'][number] => {
          const tick = Math.max(0, start - time);
          return { id: newId(), tick, durationTicks: Math.min(until, end) - time - tick, midi, hand, ...(until > end ? { held: true } : {}) };
        })
        .sort((a, b) => a.tick - b.tick || a.midi - b.midi),
    });
    sounding = sounding.filter((note) => note.end > end);
    time = end;
  });
  blocks.forEach(dropLooseHolds);
  const notes = cut === 0 ? [] : [`${count(cut, 'held note')} ${cut === 1 ? 'is' : 'are'} played again where a new part of the song begins.`];
  return { sections, notes };
}
