import { chordNamer, findChords, playedKey, simplify, suggestKey } from '@/listen/chords';
import type { Chord, SongDoc } from '@/song/schema';

type Kind = 'm' | '' | 'dim' | 'aug' | 'm6' | '6' | 'm7' | 'mmaj7' | 'maj7' | '7' | 'dim7' | 'm7b5' | 'sus2' | 'sus4';
type Span = { from: number; to: number; pitch: number; kind: Kind };

const KINDS: Kind[] = ['m', '', 'dim', 'aug', 'm6', '6', 'm7', 'mmaj7', 'maj7', '7', 'dim7', 'm7b5', 'sus2', 'sus4'];
const UNKNOWN = 168;
const NONE = 169;
const [C, D, E, F, G, A, Bb, B] = [0, 2, 4, 5, 7, 9, 10, 11];

const index = (pitch: number, kind: Kind) => pitch * 14 + KINDS.indexOf(kind);

/** Parts of [score index, number of frames of 0.1 s]. */
function scores(...parts: [number, number][]) {
  const total = parts.reduce((sum, [, frames]) => sum + frames, 0);
  const values = new Float32Array(total * 170);
  let frame = 0;
  for (const [best, frames] of parts) {
    for (let i = 0; i < frames; i++, frame++) values[frame * 170 + best] = 10;
  }
  return { frame: 0.1, values };
}

const rounded = (spans: readonly Span[]) =>
  spans.map(({ from, to, pitch, kind }) => ({ from: Math.round(from * 10) / 10, to: Math.round(to * 10) / 10, pitch, kind }));

const span = (from: number, to: number, pitch: number, kind: Kind = ''): Span => ({ from, to, pitch, kind });

describe('findChords', () => {
  test('one chord over the whole recording', () => {
    expect(rounded(findChords(scores([index(A, 'm'), 20])))).toEqual([span(0, 2, A, 'm')]);
  });

  test('every one of the 168 scores is read as its pitch and kind', () => {
    for (let pitch = 0; pitch < 12; pitch++) {
      for (const kind of KINDS) {
        expect(rounded(findChords(scores([index(pitch, kind), 10])))).toEqual([span(0, 1, pitch, kind)]);
      }
    }
  });

  test('changes come at the frames where the scores change', () => {
    const found = findChords(scores([index(C, ''), 20], [index(G, '7'), 10], [index(A, 'm'), 15]));
    expect(rounded(found)).toEqual([span(0, 2, C), span(2, 3, G, '7'), span(3, 4.5, A, 'm')]);
  });

  test('no chord gives an empty list', () => {
    expect(findChords(scores([NONE, 30]))).toEqual([]);
  });

  test('no frames give an empty list', () => {
    expect(findChords({ frame: 0.1, values: new Float32Array(0) })).toEqual([]);
  });

  test('"Where no chord is heard, nothing is written": the parts are left out', () => {
    const found = findChords(scores([NONE, 10], [index(C, ''), 20], [NONE, 20], [index(F, ''), 20], [NONE, 10]));
    expect(rounded(found)).toEqual([span(1, 3, C), span(5, 7, F)]);
  });

  test('"A chord shorter than half a second is left out, and the chord before it goes on"', () => {
    const found = findChords(scores([index(C, ''), 20], [index(F, ''), 3], [index(G, ''), 20]));
    expect(rounded(found)).toEqual([span(0, 2.3, C), span(2.3, 4.3, G)]);
  });

  test('a chord of half a second or more stays', () => {
    const found = findChords(scores([index(C, ''), 10], [index(F, ''), 5], [index(G, ''), 10]));
    expect(rounded(found)).toEqual([span(0, 1, C), span(1, 1.5, F), span(1.5, 2.5, G)]);
  });

  test('"At the start of the recording, the one after it begins earlier"', () => {
    const found = findChords(scores([index(F, ''), 3], [index(G, ''), 20]));
    expect(rounded(found)).toEqual([span(0, 2.3, G)]);
  });

  test('"The same chord twice in a row is written once", after a short one is left out', () => {
    const found = findChords(scores([index(C, ''), 20], [index(F, ''), 3], [index(C, ''), 20]));
    expect(rounded(found)).toEqual([span(0, 4.3, C)]);
  });

  test('several short chords in one place are all left out', () => {
    const found = findChords(scores([index(C, ''), 20], [index(F, ''), 2], [index(D, 'm'), 2], [index(G, ''), 20]));
    expect(rounded(found)).toEqual([span(0, 2.4, C), span(2.4, 4.4, G)]);
  });

  test('the unknown chord is never returned', () => {
    const all = [
      ...findChords(scores([UNKNOWN, 30])),
      ...findChords(scores([index(C, ''), 20], [UNKNOWN, 20], [index(G, ''), 20])),
    ];
    for (const found of all) {
      expect(KINDS).toContain(found.kind);
      expect(found.pitch).toBeGreaterThanOrEqual(0);
      expect(found.pitch).toBeLessThan(12);
    }
  });
});

describe('simplify: "the root, minor and 7. Everything else is dropped"', () => {
  const cases: [Kind, Kind][] = [
    ['', ''], ['m', 'm'], ['7', '7'], ['m7', 'm7'], ['maj7', ''], ['6', ''], ['sus4', ''], ['sus2', ''],
    ['aug', ''], ['dim', 'm'], ['m6', 'm'], ['mmaj7', 'm'], ['m7b5', 'm7'],
  ];
  test.each(cases)('"%s" becomes "%s"', (heard, simple) => {
    expect(simplify([span(0, 2, D, heard)])).toEqual([span(0, 2, D, simple)]);
  });

  test('dim7 becomes a minor chord', () => {
    const [found] = simplify([span(0, 2, B, 'dim7')]);
    expect(found?.pitch).toBe(B);
    expect(['m', 'm7']).toContain(found?.kind);
  });

  test('"Chords that are the same after that are written once"', () => {
    const spans = [span(0, 1, C), span(1, 2, C, 'maj7'), span(2, 3, C, '6'), span(3, 4, G), span(4, 5, C, 'sus4')];
    expect(simplify(spans)).toEqual([span(0, 3, C), span(3, 4, G), span(4, 5, C)]);
  });

  test('an empty list stays empty, and the input is not changed', () => {
    expect(simplify([])).toEqual([]);
    const spans = [span(0, 1, C), span(1, 2, C, 'maj7')];
    simplify(spans);
    expect(spans).toEqual([span(0, 1, C), span(1, 2, C, 'maj7')]);
  });
});

/** Chords of [pitch, kind, seconds], one after the other. */
function played(...chords: [number, Kind, number][]) {
  let time = 0;
  return chords.map(([pitch, kind, length]) => span(time, (time += length), pitch, kind));
}

describe('suggestKey', () => {
  test('nothing heard: no key', () => {
    expect(suggestKey([])).toBeNull();
  });

  test('the major key whose own chords sound longest', () => {
    expect(suggestKey(played([C, '', 4], [F, '', 2], [G, '', 2], [A, 'm', 1]))).toBe('C');
    expect(suggestKey(played([G, '', 4], [C, '', 2], [D, '', 2], [E, 'm', 1]))).toBe('G');
  });

  test('it counts the time, not the number of chords', () => {
    // Three chords of C major against one long E major, which C major does not have.
    expect(suggestKey(played([C, '', 1], [F, '', 1], [C, '', 1], [E, '', 20]))).toBe('E');
  });

  test("its minor key when that one's key chord sounds longer", () => {
    expect(suggestKey(played([A, 'm', 4], [D, 'm', 2], [E, 'm', 2], [C, '', 1]))).toBe('Am');
    expect(suggestKey(played([D, 'm', 4], [A, 'm', 2], [Bb, '', 2], [F, '', 1]))).toBe('Dm');
  });

  test('the minor key needs a longer key chord, not an equally long one', () => {
    expect(suggestKey(played([C, '', 2], [A, 'm', 2], [F, '', 1], [G, '', 1]))).toBe('C');
  });

  test('"In a tie, the key chord that sounds longer decides"', () => {
    expect(suggestKey(played([C, '', 4], [G, '', 2]))).toBe('C');
    expect(suggestKey(played([C, '', 2], [G, '', 4]))).toBe('G');
  });

  test('a flat key', () => {
    expect(suggestKey(played([Bb, '', 4], [3, '', 2], [F, '', 2]))).toBe('Bb');
  });
});

describe('playedKey: the key of the shapes with that capo', () => {
  test.each([
    ['C', 0, 'C'], ['Am', 0, 'Am'], ['Bb', 3, 'G'], ['Am', 2, 'Gm'], ['C', 1, 'B'], ['C', 2, 'Bb'],
    ['Cm', 5, 'Gm'], ['E', 4, 'C'], ['Bm', 2, 'Am'], ['G', 11, 'Ab'],
  ])('%s with capo %i is %s', (sounding, capo, shapes) => {
    expect(playedKey(sounding, capo)).toBe(shapes);
  });
});

const song = (capo: number, key?: string, chords: Chord[] = []): SongDoc => ({
  schemaVersion: 4,
  id: '00000000-0000-4000-8000-000000000000',
  meta: { title: 'T', kind: 'lyrics', timeSignature: { beats: 4, unit: 4 }, capo, links: [], notes: '', ...(key ? { key } : {}) },
  sections: [
    { id: 's', label: '', blocks: [{ type: 'lyric', id: 'l', text: 'la', chords: chords.map((chord, i) => ({ id: `c${i}`, at: 0, chord })) }] },
  ],
});

describe('chordNamer', () => {
  test('"With capo 2, a heard A is written as G"', () => {
    expect(chordNamer(song(2))({ pitch: A, kind: '' })).toEqual({ root: 'G', suffix: '' });
  });

  test('the capo goes round below C', () => {
    expect(chordNamer(song(2))({ pitch: C, kind: 'm' })).toEqual({ root: 'A#', suffix: 'm' });
  });

  test.each(KINDS.filter((kind) => kind !== 'mmaj7'))('the kind "%s" is the suffix, without a bass', (kind) => {
    expect(chordNamer(song(0))({ pitch: E, kind })).toEqual({ root: 'E', suffix: kind });
  });

  test('flats follow a flat key, sharps a sharp key', () => {
    expect(chordNamer(song(0, 'F'))({ pitch: Bb, kind: '' })).toEqual({ root: 'Bb', suffix: '' });
    expect(chordNamer(song(0, 'Dm'))({ pitch: 6, kind: '' })).toEqual({ root: 'Gb', suffix: '' });
    expect(chordNamer(song(0, 'G'))({ pitch: Bb, kind: '' })).toEqual({ root: 'A#', suffix: '' });
  });

  test('the key that is given counts before the key of the song', () => {
    expect(chordNamer(song(0, 'G'), 'F')({ pitch: Bb, kind: '' })).toEqual({ root: 'Bb', suffix: '' });
  });

  test('without a key, what the song already uses most counts, and sharps win a tie', () => {
    const flats: Chord[] = [{ root: 'Eb', suffix: '' }, { root: 'Bb', suffix: '' }, { root: 'F#', suffix: '' }];
    expect(chordNamer(song(0, undefined, flats))({ pitch: 8, kind: '' })).toEqual({ root: 'Ab', suffix: '' });
    expect(chordNamer(song(0))({ pitch: 8, kind: '' })).toEqual({ root: 'G#', suffix: '' });
    const tie: Chord[] = [{ root: 'Eb', suffix: '' }, { root: 'F#', suffix: '' }];
    expect(chordNamer(song(0, undefined, tie))({ pitch: 8, kind: '' })).toEqual({ root: 'G#', suffix: '' });
  });

  test('C major and A minor follow what the song already uses', () => {
    const flats: Chord[] = [{ root: 'Eb', suffix: '' }];
    for (const key of ['C', 'Am']) {
      expect(chordNamer(song(0, key, flats))({ pitch: Bb, kind: '' })).toEqual({ root: 'Bb', suffix: '' });
    }
  });
});
