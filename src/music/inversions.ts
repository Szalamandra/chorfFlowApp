// The lowest note of a chord, chosen by the user or by the app. See "Inversions" and "Chords close together" in PLAN.md.
import type { Inversion } from '@/settings/prefs';
import type { Chord } from '@/song/schema';

import { chordNotes, type ChordNotes } from './chord-notes';
import { pianoKeys, type PianoKey } from './diagrams';
import { guitarShapes, type GuitarShape } from './guitar-shapes';
import { NOTES, pitchOf } from './transpose';

/** The name that a choice is kept under. G# and Ab have the same one. */
export function chordKey(chord: Chord): string {
  if ('text' in chord) return chord.text;
  const name = (note: string) => NOTES.sharp[pitchOf(note)] ?? note;
  return name(chord.root) + chord.suffix + (chord.bass ? `/${name(chord.bass)}` : '');
}

/** How far a note is above the root, in half tones. */
export const aboveRoot = (chord: Chord, note: string): number => ('text' in chord ? 0 : (pitchOf(note) - pitchOf(chord.root) + 12) % 12);

/** The notes to choose the lowest one from. A written bass note leaves no choice. */
export function lowestNotes(chord: Chord): string[] {
  const known = chordNotes(chord);
  return known && known.bass === undefined ? known.notes : [];
}

const chosenNote = (chord: Chord, choice: Inversion | undefined) => choice && lowestNotes(chord).find((note) => aboveRoot(chord, note) === choice.lowest);

export type GuitarVoicing = {
  lowest: string;
  /** All shapes with this lowest note, and the number of the one to show. */
  shapes: GuitarShape[];
  index: number;
};

/** The shapes to show for a chord as it is on the screen, or null without any. */
export function guitarVoicing(chord: Chord, choice?: Inversion): GuitarVoicing | null {
  const known = chordNotes(chord);
  if (!known) return null;
  const candidates = known.bass === undefined ? [chosenNote(chord, choice) ?? [], known.notes].flat() : [known.bass];
  for (const lowest of candidates) {
    const shapes = guitarShapes(chord, lowest);
    if (shapes.length > 0) return { lowest, shapes, index: Math.max(0, shapes.findIndex(({ frets }) => frets.join() === choice?.frets?.join())) };
  }
  return null;
}

/** The keys to show for a chord as it is on the screen, or null when its notes aren't known. */
export function pianoVoicing(chord: Chord, choice?: Inversion): PianoKey[] | null {
  const known = chordNotes(chord);
  return known && pianoKeys(known, chosenNote(chord, choice));
}

/** How many keys the fingers move from one chord to another. Both go from low to high. */
export function movement(a: readonly number[], b: readonly number[]): number {
  const [few, many] = a.length <= b.length ? [a, b] : [b, a];
  // The smallest sum for the notes so far, for each number of notes of the larger chord that are used up or passed.
  let sums: number[] = many.map(() => 0).concat(0);
  for (const note of few) {
    let best = Infinity;
    sums = sums.map((_, i) => {
      if (i > 0) best = Math.min(best, (sums[i - 1] ?? Infinity) + Math.abs((many[i - 1] ?? Infinity) - note));
      return best;
    });
  }
  return Math.min(...sums);
}

/** How far the lowest note of a chord may be from that of the first one. */
const REACH = 7;
/** Up to this many chords, every combination is looked at. */
const MOST_EXACT = 8;

type Played = { key: string; chord: Chord; choice?: Inversion | undefined };
type Kind = { key: string; notes: ChordNotes; positions: PianoKey[][] };

const move = (keys: readonly PianoKey[], by: number): PianoKey[] => keys.map(({ midi, name }) => ({ midi: midi + by, name }));
const lowOf = (keys: readonly PianoKey[]) => keys[0]?.midi ?? 0;

function kindsOf(played: readonly Played[]): Kind[] {
  const kinds = new Map<string, Kind>();
  let start: number | null = null;
  for (const { key, chord, choice } of played) {
    const known = chordNotes(chord);
    if (!known || kinds.has(key)) continue;
    const { notes } = known;
    const fixed = chosenNote(chord, choice);
    const root = pianoKeys({ notes }, fixed);
    if (start === null) {
      start = lowOf(root);
      kinds.set(key, { key, notes: known, positions: [root] });
      continue;
    }
    const middle = start;
    const near = (fixed === undefined ? notes : [fixed]).flatMap((lowest) => [-12, 0, 12].map((by) => move(pianoKeys({ notes }, lowest), by)));
    // The root and the nearest places come first, so they win when others are just as good.
    const positions = near.filter((keys) => Math.abs(lowOf(keys) - middle) <= REACH).sort((a, b) => Number(b[0]?.name === notes[0]) - Number(a[0]?.name === notes[0]) || Math.abs(lowOf(a) - middle) - Math.abs(lowOf(b) - middle));
    kinds.set(key, { key, notes: known, positions });
  }
  return [...kinds.values()];
}

/** For each pair of chords, how often one follows the other. */
function countChanges(played: readonly Played[], kinds: readonly Kind[]): number[][] {
  const counts = kinds.map(() => kinds.map(() => 0));
  const order = played.map(({ key }) => kinds.findIndex((kind) => kind.key === key)).filter((i) => i >= 0);
  order.forEach((to, i) => {
    const from = order[i - 1];
    if (from === undefined || from === to) return;
    for (const [a, b] of [[from, to], [to, from]] as const) {
      const row = counts[a];
      if (row) row[b] = (row[b] ?? 0) + 1;
    }
  });
  return counts;
}

/** Chooses one position for each chord, by its number. */
function search(kinds: readonly Kind[], counts: readonly number[][]): number[] {
  const pitches = kinds.map(({ positions }) => positions.map((keys) => keys.map(({ midi }) => midi)));
  // What it costs when chord a stands at p and chord b at q.
  const costs = pitches.map((from, a) => pitches.map((to, b) => from.map((p) => to.map((q) => (counts[a]?.[b] ?? 0) * (a === b ? 0 : movement(p, q))))));
  const cost = (a: number, p: number, b: number, q: number) => costs[a]?.[b]?.[p]?.[q] ?? 0;
  const costOf = (a: number, p: number, chosen: readonly number[], among = chosen.length) => {
    let sum = 0;
    for (let b = 0; b < among; b++) if (b !== a) sum += cost(a, p, b, chosen[b] ?? 0);
    return sum;
  };
  const total = (chosen: readonly number[]) => chosen.reduce((sum, p, a) => sum + costOf(a, p, chosen, a), 0);

  /** Moves one chord after the other to a better place, until none has one. */
  const improve = (start: readonly number[]) => {
    const chosen = [...start];
    for (let changed = true; changed; ) {
      changed = false;
      pitches.forEach((positions, a) => {
        let best = costOf(a, chosen[a] ?? 0, chosen);
        positions.forEach((_, p) => {
          const next = costOf(a, p, chosen);
          if (next >= best) return;
          [best, chosen[a], changed] = [next, p, true];
        });
      });
    }
    return chosen;
  };

  const usual = kinds.map(() => 0);
  let best = improve(usual);
  let least = total(best);
  if (kinds.length <= MOST_EXACT) {
    const chosen: number[] = [];
    const go = (sum: number) => {
      if (sum >= least) return;
      const a = chosen.length;
      if (a === kinds.length) {
        [best, least] = [[...chosen], sum];
        return;
      }
      pitches[a]?.forEach((_, p) => {
        const more = costOf(a, p, chosen);
        chosen.push(p);
        go(sum + more);
        chosen.pop();
      });
    };
    go(0);
    return best;
  }
  pitches.forEach((positions, a) =>
    positions.forEach((_, p) => {
      const found = improve(usual.map((q, b) => (b === a ? p : q)));
      const sum = total(found);
      if (sum < least) [best, least] = [found, sum];
    }),
  );
  return best;
}

const known = new Map<string, Map<string, PianoKey[]>>();

/** One position on the piano for each chord, by its key. `played` has the chords in the order of the song. */
export function closePositions(played: readonly Played[]): Map<string, PianoKey[]> {
  // The same song is asked for again and again while it is shown.
  const id = JSON.stringify(played.map(({ key, chord, choice }) => [key, chord, choice?.lowest]));
  const before = known.get(id);
  if (before) return before;
  const kinds = kindsOf(played);
  const chosen = search(kinds, countChanges(played, kinds));
  const found = new Map(
    kinds.map(({ key, notes, positions }, i) => {
      const keys = positions[chosen[i] ?? 0] ?? [];
      if (notes.bass === undefined) return [key, keys];
      const low = lowOf(keys);
      return [key, [{ midi: low - (((low - pitchOf(notes.bass) - 1) % 12) + 1), name: notes.bass }, ...keys]];
    }),
  );
  if (known.size > 40) known.clear();
  known.set(id, found);
  return found;
}
