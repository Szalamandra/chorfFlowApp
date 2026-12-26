// Written from "The notes of a chord" and "Guitar shapes" in PLAN.md.
import { chordNotes } from '@/music/chord-notes';
import { guitarShapes, type GuitarShape } from '@/music/guitar-shapes';
import type { Chord } from '@/song/schema';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// Semitones above the root, listed from the root upwards.
const INTERVALS: [string, number[]][] = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['7', [0, 4, 7, 10]],
  ['m7', [0, 3, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['dim', [0, 3, 6]],
  ['dim7', [0, 3, 6, 9]],
  ['m7b5', [0, 3, 6, 10]],
  ['aug', [0, 4, 8]],
  ['sus2', [0, 2, 7]],
  ['sus4', [0, 5, 7]],
  ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]],
  ['9', [0, 4, 7, 10, 14]],
  ['add9', [0, 4, 7, 14]],
  ['7sus4', [0, 5, 7, 10]],
];

const NOTE_NAME = /^[A-G](#|b)?$/;
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const TUNING = [40, 45, 50, 55, 59, 64];

function pitchClass(name: string): number {
  const base = LETTERS[name.charAt(0)] ?? NaN;
  const step = name.charAt(1) === '#' ? 1 : name.charAt(1) === 'b' ? -1 : 0;
  return (base + step + 12) % 12;
}

function tonesOf(root: string, intervals: number[]): number[] {
  return intervals.map((interval) => (pitchClass(root) + interval) % 12);
}

describe('chordNotes', () => {
  test('has the right pitches, from the root upwards, for every suffix and root', () => {
    for (const [suffix, intervals] of INTERVALS) {
      for (const root of ROOTS) {
        const notes = chordNotes({ root, suffix })?.notes;
        expect({ root, suffix, pitches: notes?.map(pitchClass) }).toEqual({
          root,
          suffix,
          pitches: tonesOf(root, intervals),
        });
      }
    }
  });

  test('spells well-known chords, such as "C E G for C and B D F# for Bm"', () => {
    const known: [string, string, string][] = [
      ['C', '', 'C E G'],
      ['B', 'm', 'B D F#'],
      ['Bb', '', 'Bb D F'],
      ['F#', 'm', 'F# A C#'],
      ['C#', 'm7', 'C# E G# B'],
      ['D', '', 'D F# A'],
      ['E', '', 'E G# B'],
      ['A', 'm', 'A C E'],
      ['G', '7', 'G B D F'],
      ['A', '7', 'A C# E G'],
      ['Eb', '', 'Eb G Bb'],
      ['F', 'm', 'F Ab C'],
      ['D', 'm7', 'D F A C'],
      ['C', 'maj7', 'C E G B'],
    ];
    for (const [root, suffix, notes] of known) {
      expect(chordNotes({ root, suffix })?.notes).toEqual(notes.split(' '));
    }
  });

  test('"A double sharp or double flat is written as the plain note": Cdim7 ends on A', () => {
    expect(chordNotes({ root: 'C', suffix: 'dim7' })?.notes).toEqual(['C', 'Eb', 'Gb', 'A']);
    for (const [suffix] of INTERVALS) {
      for (const root of ROOTS) {
        for (const name of chordNotes({ root, suffix })?.notes ?? []) expect(name).toMatch(NOTE_NAME);
      }
    }
  });

  test('"A bass note is given separately, whether or not it belongs to the chord"', () => {
    for (const root of ROOTS) {
      for (const suffix of ['', 'm']) {
        const plain = chordNotes({ root, suffix });
        expect(plain?.bass).toBeUndefined();
        for (const bass of ROOTS) {
          const slash = chordNotes({ root, suffix, bass });
          expect(slash?.notes).toEqual(plain?.notes);
          expect(slash?.bass).toMatch(NOTE_NAME);
          expect(pitchClass(slash?.bass ?? '')).toBe(pitchClass(bass));
        }
      }
    }
    expect(chordNotes({ root: 'D', suffix: '', bass: 'F#' })).toEqual({ notes: ['D', 'F#', 'A'], bass: 'F#' });
    expect(chordNotes({ root: 'C', suffix: '', bass: 'Bb' })).toEqual({ notes: ['C', 'E', 'G'], bass: 'Bb' });
  });

  test('a { text } chord or an unsure suffix "has no known notes"', () => {
    for (const text of ['N.C.', 'Coda', '|', 'x2']) expect(chordNotes({ text })).toBeNull();
    for (const root of ROOTS) {
      expect(chordNotes({ root, suffix: '2' })).toBeNull();
      expect(chordNotes({ root, suffix: '7alt' })).toBeNull();
    }
  });

  test('4 means sus4, and m7-5 means m7b5', () => {
    for (const root of ROOTS) {
      expect(chordNotes({ root, suffix: '4' })).toEqual(chordNotes({ root, suffix: 'sus4' }));
      expect(chordNotes({ root, suffix: 'm7-5' })).toEqual(chordNotes({ root, suffix: 'm7b5' }));
    }
  });

  test('(b5) and b5 on C belong to C, not to Cb', () => {
    for (const suffix of ['(b5)', 'b5']) {
      const result = chordNotes({ root: 'C', suffix });
      // Unknown is allowed; a chord built on Cb is not.
      if (result !== null) expect(result.notes).toEqual(['C', 'E', 'Gb']);
    }
  });
});

// Returns what breaks the rules under "Guitar shapes" in one shape.
function faults(shape: GuitarShape, root: string, intervals: number[], bass?: string): string[] {
  const found: string[] = [];
  const { frets, fingers, barres } = shape;
  if (frets.length !== 6) found.push('frets has not six entries');
  if (fingers.length !== 6) found.push('fingers has not six entries');

  const sounding: number[] = [];
  frets.forEach((fret, string) => {
    if (fret === null) return;
    if (!Number.isInteger(fret) || fret < 0 || fret > 24) found.push(`impossible fret ${fret}`);
    sounding.push(((TUNING[string] ?? NaN) + fret) % 12);
  });
  if (sounding.length === 0) found.push('no string sounds');

  const tones = tonesOf(root, intervals);
  const bassTone = bass === undefined ? undefined : pitchClass(bass);
  sounding.forEach((pitch, index) => {
    const isBass = index === 0 && pitch === bassTone;
    if (!tones.includes(pitch) && !isBass) found.push(`a string plays a note outside the chord: ${pitch}`);
  });
  if (bassTone !== undefined && sounding[0] !== bassTone) found.push('the lowest string does not play the bass');

  const fifth = (pitchClass(root) + 7) % 12;
  const mayMiss = intervals.length >= 4 && intervals.includes(7);
  for (const tone of tones) {
    if (!sounding.includes(tone) && !(mayMiss && tone === fifth)) found.push(`chord note ${tone} is silent`);
  }

  fingers.forEach((finger, string) => {
    if (finger === null) return;
    if (![1, 2, 3, 4].includes(finger)) found.push(`impossible finger ${finger}`);
    const fret = frets[string];
    if (fret === null || fret === undefined || fret === 0) found.push('a finger on a muted or open string');
  });
  for (const barre of barres) {
    if (barre <= 0 || !frets.includes(barre)) found.push(`barre at fret ${barre} is not played`);
  }
  return found;
}

function allFaults(chord: { root: string; suffix: string; bass?: string }, intervals: number[]): string[] {
  const name = `${chord.root}${chord.suffix}${chord.bass ? `/${chord.bass}` : ''}`;
  const shapes = guitarShapes(chord);
  const found = shapes.flatMap((shape, index) =>
    faults(shape, chord.root, intervals, chord.bass).map((fault) => `${name} #${index}: ${fault}`),
  );
  // "The same shape is never listed twice."
  const distinct = new Set(shapes.map((shape) => JSON.stringify(shape.frets)));
  if (distinct.size !== shapes.length) found.push(`${name}: a shape is listed twice`);
  return found;
}

describe('guitarShapes', () => {
  test('every shape of every suffix and root follows the rules', () => {
    const found: string[] = [];
    for (const [suffix, intervals] of INTERVALS) {
      for (const root of ROOTS) found.push(...allFaults({ root, suffix }, intervals));
    }
    for (const root of ROOTS) {
      found.push(...allFaults({ root, suffix: '4' }, [0, 5, 7]));
      found.push(...allFaults({ root, suffix: 'm7-5' }, [0, 3, 6, 10]));
    }
    expect(found).toEqual([]);
  });

  test('every shape of a major or minor chord with a bass note follows the rules', () => {
    const found: string[] = [];
    for (const root of ROOTS) {
      for (const bass of ROOTS) {
        found.push(...allFaults({ root, suffix: '', bass }, [0, 4, 7]));
        found.push(...allFaults({ root, suffix: 'm', bass }, [0, 3, 7]));
      }
    }
    expect(found).toEqual([]);
  });

  test('every plain major, minor, 7 and m7 chord has a shape', () => {
    const missing: string[] = [];
    for (const suffix of ['', 'm', '7', 'm7']) {
      for (const root of ROOTS) {
        if (guitarShapes({ root, suffix }).length === 0) missing.push(`${root}${suffix}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test('the most common open shape comes first', () => {
    const x = null;
    const open: [string, string, (number | null)[]][] = [
      ['C', '', [x, 3, 2, 0, 1, 0]],
      ['G', '', [3, 2, 0, 0, 0, 3]],
      ['D', '', [x, x, 0, 2, 3, 2]],
      ['A', 'm', [x, 0, 2, 2, 1, 0]],
      ['E', 'm', [0, 2, 2, 0, 0, 0]],
    ];
    for (const [root, suffix, frets] of open) {
      expect(guitarShapes({ root, suffix })[0]?.frets).toEqual(frets);
    }
  });

  test('D/F# has a shape', () => {
    expect(guitarShapes({ root: 'D', suffix: '', bass: 'F#' }).length).toBeGreaterThan(0);
  });

  test('"The app never invents a shape"', () => {
    const none: Chord[] = [
      { root: 'A#', suffix: 'dim', bass: 'C#' },
      { root: 'C', suffix: '2' },
      { root: 'C', suffix: '7alt' },
      { text: 'N.C.' },
    ];
    for (const chord of none) expect(guitarShapes(chord)).toEqual([]);
  });
});
