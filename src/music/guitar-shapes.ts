// Ways to play a chord on the guitar. See "Guitar shapes" in PLAN.md.
import library from '@tombatossals/chords-db/lib/guitar.json';

import type { Chord } from '@/song/schema';

import { chordNotes } from './chord-notes';
import { pitchOf } from './transpose';

/** Six strings, the lowest (E) first. */
export type GuitarShape = {
  /** Counted from the nut, or from the capo. 0 is an open string, null a muted one. */
  frets: (number | null)[];
  /** 1 is the index finger. null on open and muted strings, and where the library doesn't say. */
  fingers: (number | null)[];
  /** Frets where one finger holds down several strings. */
  barres: number[];
};

type Listed = { root: number; withBass: boolean; shape: GuitarShape; pitches: number[] };

const OPEN_STRINGS = [40, 45, 50, 55, 59, 64];

function readLibrary(): Listed[] {
  return Object.entries(library.chords).flatMap(([name, chords]) =>
    chords.flatMap(({ suffix, positions }) =>
      positions.map(({ frets, fingers, baseFret, barres }) => {
        const real = (fret: number) => (fret === 0 ? 0 : fret + baseFret - 1);
        const played = frets.map((fret) => (fret < 0 ? null : real(fret)));
        return {
          root: pitchOf(name.replace('sharp', '#')),
          withBass: suffix.includes('/'),
          shape: { frets: played, fingers: played.map((fret, i) => (fret ? fingers[i] || null : null)), barres: barres.map(real) },
          pitches: played.flatMap((fret, i) => (fret === null ? [] : [((OPEN_STRINGS[i] ?? 0) + fret) % 12])),
        };
      }),
    ),
  );
}

let listed: Listed[] | undefined;

/** All shapes in the library that really play this chord, the most common first. The library's own labels aren't trusted. */
export function guitarShapes(chord: Chord): GuitarShape[] {
  const known = chordNotes(chord);
  if (!known || 'text' in chord) return [];
  listed ??= readLibrary();

  const root = pitchOf(chord.root);
  const notes = known.notes.map(pitchOf);
  const bass = known.bass === undefined ? undefined : pitchOf(known.bass);
  // An altered fifth, as in C7b5, is what makes the chord, so only a perfect one may be missing.
  const fifth = notes.length > 3 ? (root + 7) % 12 : undefined;

  const fits = ({ root: listedRoot, withBass, pitches }: Listed) => {
    const [lowest, ...others] = pitches;
    if (bass === undefined ? listedRoot !== root || withBass : lowest !== bass) return false;
    const sounding = bass === undefined ? pitches : others;
    // The bass note may be outside the chord, but then only the lowest string plays it.
    if (!sounding.every((pitch) => notes.includes(pitch))) return false;
    return notes.every((note) => note === fifth || pitches.includes(note));
  };

  const seen = new Set<string>();
  const found = listed.filter((entry) => {
    const id = entry.shape.frets.join();
    if (!fits(entry) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  // For a chord with a bass note, the shapes listed under its own root come first.
  return found.sort((a, b) => Number(b.root === root) - Number(a.root === root)).map(({ shape }) => shape);
}
