// Ways to play a chord on the guitar. See "Guitar shapes" in PLAN.md.
import library from '@tombatossals/chords-db/lib/guitar.json';

import type { Chord } from '@/song/schema';

import { chordNotes, type ChordNotes } from './chord-notes';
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

/** `bass` is the lowest note in the name that the library gives the shape. */
type Listed = { root: number; bass: number | undefined; muted: boolean; shape: GuitarShape; pitches: number[] };

const OPEN_STRINGS = [40, 45, 50, 55, 59, 64];
const MOST_MUTED = 2;
const FEWEST_STRINGS = 4;

const pitchesOf = (frets: GuitarShape['frets']) => frets.flatMap((fret, i) => (fret === null ? [] : [((OPEN_STRINGS[i] ?? 0) + fret) % 12]));

/** The same shape with one or two of its lowest strings muted, where that gives another lowest note. */
function mute(listed: Listed): Listed[] {
  const strings = listed.shape.frets.flatMap((fret, i) => (fret === null ? [] : [i]));
  return Array.from({ length: Math.min(MOST_MUTED, strings.length - FEWEST_STRINGS) }, (_, i) => {
    const first = strings[i + 1] ?? 0;
    const frets = listed.shape.frets.map((fret, string) => (string < first ? null : fret));
    return {
      ...listed,
      muted: true,
      shape: { frets, fingers: listed.shape.fingers.map((finger, string) => (string < first ? null : finger)), barres: listed.shape.barres.filter((fret) => frets.includes(fret)) },
      pitches: pitchesOf(frets),
    };
  }).filter(({ pitches }) => pitches[0] !== listed.pitches[0]);
}

function readLibrary(): Listed[] {
  return Object.entries(library.chords).flatMap(([name, chords]) =>
    chords.flatMap(({ suffix, positions }) =>
      positions.flatMap(({ frets, fingers, baseFret, barres }) => {
        const real = (fret: number) => (fret === 0 ? 0 : fret + baseFret - 1);
        const played = frets.map((fret) => (fret < 0 ? null : real(fret)));
        const bass = suffix.split('/')[1];
        const shape: Listed = {
          root: pitchOf(name.replace('sharp', '#')),
          bass: bass ? pitchOf(bass) : undefined,
          muted: false,
          shape: { frets: played, fingers: played.map((fret, i) => (fret ? fingers[i] || null : null)), barres: barres.map(real) },
          pitches: pitchesOf(played),
        };
        return [shape, ...mute(shape)];
      }),
    ),
  );
}

let listed: Listed[] | undefined;
const found = new Map<string, GuitarShape[]>();

/** All shapes that really play this chord with this lowest note, the usual one first. The library's own labels aren't trusted. */
function findShapes(root: number, { notes }: ChordNotes, lowest: number): GuitarShape[] {
  listed ??= readLibrary();
  const tones = notes.map(pitchOf);
  // An altered fifth, as in C7b5, is what makes the chord, so only a perfect one may be missing.
  const fifth = tones.length > 3 ? (root + 7) % 12 : undefined;
  const fits = ({ pitches: [first, ...others] }: Listed) =>
    // The lowest note may be outside the chord, but then only the lowest string plays it.
    first === lowest && others.every((pitch) => tones.includes(pitch)) && tones.every((tone) => tone === fifth || tone === first || others.includes(tone));

  const rank = (shape: Listed) => {
    const own = shape.root === root ? 0 : 1;
    if (lowest === root) return own;
    return shape.muted ? 3 + own : own === 0 && shape.bass === lowest ? 0 : 1 + own;
  };
  const seen = new Set<string>();
  return listed
    .filter(fits)
    .sort((a, b) => rank(a) - rank(b))
    .flatMap(({ shape }) => {
      const id = shape.frets.join();
      if (seen.has(id)) return [];
      seen.add(id);
      return [shape];
    });
}

/** The shapes of a chord with its bass note at the bottom, or without one with `lowest`, or else its root. */
export function guitarShapes(chord: Chord, lowest?: string): GuitarShape[] {
  const known = chordNotes(chord);
  if (!known || 'text' in chord) return [];
  const root = pitchOf(chord.root);
  const bottom = pitchOf(known.bass ?? lowest ?? chord.root);
  const key = [root, bottom, ...known.notes.map(pitchOf)].join();
  const shapes = found.get(key) ?? findShapes(root, known, bottom);
  found.set(key, shapes);
  return shapes;
}
