import type { Chord } from '@/song/schema';

import { chordNotes } from '../chord-notes';
import { describeShape, drawGuitar, drawPiano, pianoKeys, type DiagramColors } from '../diagrams';
import { guitarShapes, type GuitarShape } from '../guitar-shapes';

const colors: DiagramColors = { fretboard: 'BOARD', ivory: 'IVORY', ebony: 'EBONY', gold: 'GOLD', onGold: 'ONGOLD', ink: 'INK' };
const keysOf = (chord: Chord) => {
  const notes = chordNotes(chord);
  if (!notes) throw new Error('No notes');
  return pianoKeys(notes);
};
const texts = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, text]) => text);
const goldDots = (svg: string) => [...svg.matchAll(/<circle[^>]*fill="GOLD"/g)].length;
const goldBars = (svg: string) => [...svg.matchAll(/<rect[^>]*fill="GOLD"/g)].length;

describe('piano keys', () => {
  it('goes upwards from the root', () => {
    expect(keysOf({ root: 'C', suffix: '' })).toEqual([{ midi: 60, name: 'C' }, { midi: 64, name: 'E' }, { midi: 67, name: 'G' }]);
    expect(keysOf({ root: 'Bb', suffix: '' }).map(({ midi }) => midi)).toEqual([70, 74, 77]);
  });

  it('puts the bass note lowest', () => {
    expect(keysOf({ root: 'D', suffix: '', bass: 'F#' })).toEqual([
      { midi: 54, name: 'F#' },
      { midi: 62, name: 'D' },
      { midi: 66, name: 'F#' },
      { midi: 69, name: 'A' },
    ]);
  });

  it('highlights and names each note once, on a keyboard that looks complete', () => {
    for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      for (const bass of [undefined, 'E', 'F']) {
        const keys = keysOf({ root, suffix: '7', ...(bass && { bass }) });
        const { svg } = drawPiano(keys, colors);
        expect(goldBars(svg)).toBe(keys.length);
        expect(texts(svg).sort()).toEqual(keys.map(({ name }) => name).sort());
        // C to E has 3 white keys and F to B has 4, so nothing else is possible.
        const white = [...svg.matchAll(/height="118"/g)].length;
        expect([3, 4, 7, 10, 11, 14, 17, 18, 21]).toContain(white);
      }
    }
  });
});

describe('guitar drawing', () => {
  const D7: GuitarShape = { frets: [null, null, 0, 2, 1, 2], fingers: [null, null, null, 2, 1, 3], barres: [] };

  it('draws a dot with its finger for every pressed string', () => {
    const { svg } = drawGuitar(D7, colors);
    expect(goldDots(svg)).toBe(3);
    expect(texts(svg).sort()).toEqual(['1', '2', '3']);
  });

  it('leaves the finger numbers out of a small drawing', () => {
    expect(texts(drawGuitar(D7, colors, true).svg)).toEqual([]);
    expect(goldDots(drawGuitar(D7, colors, true).svg)).toBe(3);
  });

  it('draws a barre once, and names the fret where a higher shape starts', () => {
    const { svg } = drawGuitar({ frets: [5, 7, 7, 6, 5, 5], fingers: [1, 3, 4, 2, 1, 1], barres: [5] }, colors);
    expect(goldBars(svg)).toBe(1);
    expect(goldDots(svg)).toBe(3);
    expect(texts(svg).sort()).toEqual(['1', '2', '3', '4', '5']);
  });

  it('keeps every shape of the library inside its picture, with each pressed string marked', () => {
    let count = 0;
    for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      for (const suffix of ['', 'm', '7', 'm7', 'maj7', 'dim', 'sus4', '6', '9', 'aug']) {
        for (const shape of guitarShapes({ root, suffix })) {
          const { svg } = drawGuitar(shape, colors);
          const [, height] = svg.match(/viewBox="0 0 \d+ (\d+)"/) ?? [];
          for (const [, y] of svg.matchAll(/cy="([\d.]+)"/g)) {
            expect(Number(y)).toBeGreaterThan(0);
            expect(Number(y)).toBeLessThan(Number(height) - 6);
          }
          const pressed = shape.frets.filter((fret) => fret).length;
          expect(goldDots(svg) + goldBars(svg)).toBeGreaterThan(0);
          expect(goldDots(svg)).toBeLessThanOrEqual(pressed);
          // Whatever has no dot of its own lies under a barre.
          if (goldBars(svg) === 0) expect(goldDots(svg)).toBe(pressed);
          count++;
        }
      }
    }
    expect(count).toBeGreaterThan(200);
  });

  it('is described for screen readers', () => {
    expect(describeShape(D7)).toBe('Strings from low to high: muted, muted, open, fret 2, fret 1, fret 2');
  });
});
