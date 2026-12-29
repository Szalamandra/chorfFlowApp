// Written from "The notes of a chord", "Guitar shapes", "Piano keys", "Inversions" and
// "Chords close together" in PLAN.md.
import library from '@tombatossals/chords-db/lib/guitar.json';

import { guitarShapes } from '@/music/guitar-shapes';
import {
  aboveRoot,
  chordKey,
  closePositions,
  guitarVoicing,
  lowestNotes,
  movement,
  pianoVoicing,
} from '@/music/inversions';
import { songViewPrefsSchema, type Inversion } from '@/settings/prefs';
import type { Chord } from '@/song/schema';

type Named = { root: string; suffix: string; bass?: string };
type Frets = (number | null)[];
type Key = { midi: number; name: string };

const x = null;
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const INTERVALS: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 4, 7, 14],
  m7b5: [0, 3, 6, 10],
};
const SUFFIXES = Object.keys(INTERVALS);
const TUNING = [40, 45, 50, 55, 59, 64];
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const mod = (n: number) => ((n % 12) + 12) % 12;
function pc(name: string): number {
  const step = name.charAt(1) === '#' ? 1 : name.charAt(1) === 'b' ? -1 : 0;
  return mod((LETTERS[name.charAt(0)] ?? NaN) + step);
}
const label = (c: Named) => `${c.root}${c.suffix}${c.bass ? `/${c.bass}` : ''}`;
const ch = (root: string, suffix = '', bass?: string): Named => (bass ? { root, suffix, bass } : { root, suffix });

function sounding(frets: Frets): number[] {
  return frets.flatMap((fret, string) => (fret === null ? [] : [mod((TUNING[string] ?? NaN) + fret)]));
}

// "Every string that sounds must play a note of the chord. Every note of the chord must sound.
// Only a perfect fifth may be missing, and only in chords of four or more notes."
function fits(frets: Frets, root: string, intervals: number[], lowest: number): boolean {
  const notes = sounding(frets);
  const tones = intervals.map((i) => mod(pc(root) + i));
  if (notes[0] !== lowest) return false;
  if (notes.some((n) => !tones.includes(n))) return false;
  const mayMiss = intervals.length >= 4 && intervals.includes(7);
  return tones.every((t) => notes.includes(t) || (mayMiss && t === mod(pc(root) + 7)));
}

type Listed = { frets: Frets; fingers: Frets };
function toListed(p: { frets: number[]; fingers: number[]; baseFret: number }): Listed {
  return {
    frets: p.frets.map((f) => (f < 0 ? null : f === 0 ? 0 : f + p.baseFret - 1)),
    fingers: p.fingers.map((f, i) => (f === 0 || (p.frets[i] ?? -1) <= 0 ? null : f)),
  };
}
const ALL_LISTED = Object.values(library.chords).flat().flatMap((entry) => entry.positions.map(toListed));
const LISTED_FRETS = new Set(ALL_LISTED.map((s) => JSON.stringify(s.frets)));

function listedUnder(root: string, suffix: string): Listed[] {
  const name = suffix === '' ? 'major' : suffix === 'm' ? 'minor' : suffix;
  return Object.values(library.chords)
    .flat()
    .filter((e) => pc(e.key) === pc(root) && e.suffix === name)
    .flatMap((e) => e.positions.map(toListed));
}

// One or two of the lowest sounding strings muted.
function mutings(frets: Frets): Frets[] {
  const strings = frets.flatMap((f, i) => (f === null ? [] : [i]));
  return [1, 2].map((count) => frets.map((f, i) => (strings.slice(0, count).includes(i) ? null : f)));
}

describe('guitarShapes with a chosen lowest note', () => {
  type Case = { root: string; suffix: string; note: number; shapes: { frets: Frets; fingers: Frets }[] };
  let cases: Case[] = [];
  beforeAll(() => {
    cases = ROOTS.flatMap((root) =>
      SUFFIXES.flatMap((suffix) =>
        INTERVALS[suffix]!.map((interval) => {
          const note = mod(pc(root) + interval);
          const name = ROOTS[note]!;
          return { root, suffix, note, shapes: guitarShapes({ root, suffix }, name) };
        }),
      ),
    );
  });

  test('every shape sounds only chord notes, all required ones, with the promised lowest string', () => {
    const bad = cases.flatMap(({ root, suffix, note, shapes }) =>
      shapes
        .filter((s) => s.frets.length !== 6 || !fits(s.frets, root, INTERVALS[suffix]!, note))
        .map((s) => `${root}${suffix} lowest ${ROOTS[note]}: ${JSON.stringify(s.frets)}`),
    );
    expect(bad).toEqual([]);
  });

  test('"The same shape is never listed twice"', () => {
    const bad = cases
      .filter((c) => new Set(c.shapes.map((s) => JSON.stringify(s.frets))).size !== c.shapes.length)
      .map((c) => `${c.root}${c.suffix} lowest ${ROOTS[c.note]}`);
    expect(bad).toEqual([]);
  });

  test('"The app never invents a shape": each is listed, or a listed one with 1 or 2 low strings muted and 4 sounding', () => {
    const muted = new Map<string, Frets[]>();
    for (const listed of ALL_LISTED) {
      for (const frets of mutings(listed.frets)) {
        if (sounding(frets).length < 4 || sounding(frets)[0] === sounding(listed.frets)[0]) continue;
        const key = JSON.stringify(frets);
        muted.set(key, [...(muted.get(key) ?? []), listed.fingers]);
      }
    }
    const bad: string[] = [];
    for (const { root, suffix, shapes } of cases) {
      for (const shape of shapes) {
        const key = JSON.stringify(shape.frets);
        if (LISTED_FRETS.has(key)) continue;
        const parents = muted.get(key);
        if (!parents) bad.push(`${root}${suffix}: ${key} is not from the library`);
        // "The fingers stay as listed"
        else if (!parents.some((f) => shape.fingers.every((g, i) => g === (shape.frets[i] === null ? null : f[i]))))
          bad.push(`${root}${suffix}: ${key} has other fingers than listed`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('every fitting shape listed under the chord is there, and so are its fitting muted versions', () => {
    const missing: string[] = [];
    for (const { root, suffix, note, shapes } of cases) {
      const have = new Set(shapes.map((s) => JSON.stringify(s.frets)));
      for (const listed of listedUnder(root, suffix)) {
        const candidates = [
          listed.frets,
          ...mutings(listed.frets).filter((f) => sounding(f).length >= 4 && sounding(f)[0] !== sounding(listed.frets)[0]),
        ];
        for (const frets of candidates) {
          if (fits(frets, root, INTERVALS[suffix]!, note) && !have.has(JSON.stringify(frets)))
            missing.push(`${root}${suffix} lowest ${ROOTS[note]}: ${JSON.stringify(frets)}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test('"With another lowest note ... then the muted ones": no listed shape follows a muted one', () => {
    const bad = cases
      .filter((c) => c.note !== pc(c.root))
      .filter((c) => {
        const listed = c.shapes.map((s) => LISTED_FRETS.has(JSON.stringify(s.frets)));
        const firstMuted = listed.indexOf(false);
        return firstMuted >= 0 && listed.slice(firstMuted).includes(true);
      })
      .map((c) => `${c.root}${c.suffix} lowest ${ROOTS[c.note]}`);
    expect(bad).toEqual([]);
  });

  test('without a lowest note it is the root', () => {
    for (const root of ROOTS) {
      for (const suffix of SUFFIXES) {
        expect(guitarShapes({ root, suffix })).toEqual(guitarShapes({ root, suffix }, root));
      }
    }
  });

  test.each<[string, Named, Frets]>([
    ['B', ch('B'), [x, 2, 4, 4, 4, 2]],
    ['Bm', ch('B', 'm'), [x, 2, 4, 4, 3, 2]],
    ['Cmaj7', ch('C', 'maj7'), [x, 3, 2, 0, 0, 0]],
    ['Cadd9', ch('C', 'add9'), [x, 3, 2, 0, 3, 0]],
    ['D/F#', ch('D', '', 'F#'), [2, 0, 0, 2, 3, 2]],
    ['C', ch('C'), [x, 3, 2, 0, 1, 0]],
    ['G', ch('G'), [3, 2, 0, 0, 0, 3]],
  ])('%s starts with its usual shape', (_name, chord, frets) => {
    expect(guitarShapes(chord)[0]?.frets).toEqual(frets);
  });

  test('D with F# chosen starts with the shape listed as D/F#', () => {
    expect(guitarShapes(ch('D'), 'F#')[0]?.frets).toEqual([2, 0, 0, 2, 3, 2]);
  });

  test('a written bass note has the same shapes as the chosen note', () => {
    const set = (chord: Named, lowest?: string) => guitarShapes(chord, lowest).map((s) => JSON.stringify(s.frets)).sort();
    for (const root of ROOTS) {
      for (const suffix of ['', 'm']) {
        for (const i of INTERVALS[suffix]!.slice(1)) {
          const note = ROOTS[mod(pc(root) + i)]!;
          expect({ root, suffix, note, shapes: set(ch(root, suffix, note)) }).toEqual({ root, suffix, note, shapes: set(ch(root, suffix), note) });
        }
      }
    }
  });

  test('"A written bass always wins over lowest"', () => {
    for (const lowest of ['C', 'G', 'D']) {
      expect(guitarShapes(ch('C', '', 'E'), lowest)).toEqual(guitarShapes(ch('C', '', 'E')));
      expect(guitarShapes(ch('D', '', 'F#'), lowest)).toEqual(guitarShapes(ch('D', '', 'F#')));
    }
    for (const s of guitarShapes(ch('C', '', 'E'), 'G')) expect(sounding(s.frets)[0]).toBe(4);
  });

  test('a sharp and a flat name of the lowest note give the same shapes', () => {
    expect(guitarShapes(ch('E'), 'Ab')).toEqual(guitarShapes(ch('E'), 'G#'));
    expect(guitarShapes(ch('Ab'))).toEqual(guitarShapes(ch('G#')));
  });

  test('[] for unknown notes', () => {
    for (const chord of [{ text: 'N.C.' }, ch('C', '2'), ch('C', '7alt')] as Chord[]) {
      expect(guitarShapes(chord)).toEqual([]);
      expect(guitarShapes(chord, 'E')).toEqual([]);
    }
  });
});

describe('chordKey, aboveRoot and lowestNotes', () => {
  test('"The same chord with a sharp or a flat name, such as G# and Ab, has the same choice"', () => {
    for (const [a, b] of [['G#', 'Ab'], ['C#', 'Db'], ['D#', 'Eb'], ['F#', 'Gb'], ['A#', 'Bb']] as const) {
      for (const suffix of SUFFIXES) expect(chordKey(ch(a, suffix))).toBe(chordKey(ch(b, suffix)));
    }
    expect(chordKey(ch('E', '', 'G#'))).toBe(chordKey(ch('E', '', 'Ab')));
  });

  test('different chords have different keys, also with and without a written bass', () => {
    const chords = ROOTS.flatMap((root) => SUFFIXES.map((suffix) => ch(root, suffix)));
    chords.push(ch('C', '', 'E'), ch('C', '', 'G'), ch('C', '', 'Bb'), ch('D', '', 'F#'));
    expect(new Set(chords.map((c) => chordKey(c))).size).toBe(chords.length);
  });

  test('aboveRoot counts half tones above the root, 0 to 11', () => {
    expect(aboveRoot(ch('C'), 'C')).toBe(0);
    expect(aboveRoot(ch('C'), 'E')).toBe(4);
    expect(aboveRoot(ch('C'), 'G')).toBe(7);
    expect(aboveRoot(ch('A', 'm'), 'C')).toBe(3);
    expect(aboveRoot(ch('B'), 'D#')).toBe(4);
    expect(aboveRoot(ch('G'), 'D')).toBe(7);
    expect(aboveRoot(ch('Ab'), 'G#')).toBe(0);
    expect(aboveRoot(ch('C', 'add9'), 'D')).toBe(2);
    expect(aboveRoot(ch('C', 'dim7'), 'A')).toBe(9);
  });

  test('lowestNotes gives the notes of the chord from the root upwards', () => {
    expect(lowestNotes(ch('C'))).toEqual(['C', 'E', 'G']);
    expect(lowestNotes(ch('B', 'm'))).toEqual(['B', 'D', 'F#']);
    expect(lowestNotes(ch('G', '7'))).toEqual(['G', 'B', 'D', 'F']);
    expect(lowestNotes(ch('C', 'add9'))).toEqual(['C', 'E', 'G', 'D']);
    expect(lowestNotes(ch('C', 'dim7'))).toEqual(['C', 'Eb', 'Gb', 'A']);
  });

  test('lowestNotes is [] for a written bass note or unknown notes', () => {
    for (const chord of [ch('C', '', 'E'), ch('C', '', 'Bb'), ch('C', '', 'C'), ch('C', '2'), ch('C', '7alt'), { text: 'N.C.' }] as Chord[]) {
      expect(lowestNotes(chord)).toEqual([]);
    }
  });
});

describe('guitarVoicing', () => {
  const frets = (shapes: { frets: Frets }[] | undefined) => shapes?.map((s) => JSON.stringify(s.frets));
  const shown = (chord: Chord, choice?: Inversion) => {
    const v = guitarVoicing(chord, choice);
    return v && { lowest: pc(v.lowest), index: v.index, shapes: v.shapes };
  };

  test('without a choice the root is at the bottom, or else the next note that has a shape', () => {
    const suffixes = [...SUFFIXES, 'dim7', '7sus4', '9', '11', '13', 'maj9', 'm9', 'maj13', '7b5', '7#9', 'mmaj7', 'maj11', 'madd9'];
    let replaced = 0;
    for (const root of ROOTS) {
      for (const suffix of suffixes) {
        const chord = ch(root, suffix);
        const note = lowestNotes(chord).find((n) => guitarShapes(chord, n).length > 0);
        const expected = note === undefined ? null : { lowest: pc(note), index: 0, shapes: guitarShapes(chord, note) };
        const actual = shown(chord);
        if (note !== undefined && pc(note) !== pc(root)) replaced++;
        if (expected === null) expect({ chord: label(chord), shapes: actual?.shapes ?? [] }).toEqual({ chord: label(chord), shapes: [] });
        else expect({ chord: label(chord), ...actual }).toEqual({ chord: label(chord), ...expected });
      }
    }
    // Some chord must lack a root shape, or the second half of the rule goes untested.
    expect(replaced).toBeGreaterThan(0);
  });

  test('a chosen lowest note is used', () => {
    const v = guitarVoicing(ch('C'), { lowest: 4 });
    expect(pc(v!.lowest)).toBe(4);
    expect(v!.index).toBe(0);
    expect(v!.shapes).toEqual(guitarShapes(ch('C'), 'E'));
  });

  test('a chosen shape is shown', () => {
    const shapes = guitarShapes(ch('C'), 'E');
    expect(shapes.length).toBeGreaterThan(1);
    const last = shapes.length - 1;
    const v = guitarVoicing(ch('C'), { lowest: 4, frets: shapes[last]!.frets });
    expect(v!.index).toBe(last);
    expect(frets(v!.shapes)).toEqual(frets(shapes));
  });

  test('a choice made for a G# chord counts for Ab', () => {
    const shapes = guitarShapes(ch('G#'), 'C');
    expect(shapes.length).toBeGreaterThan(0);
    const last = shapes.length - 1;
    expect(guitarVoicing(ch('Ab'), { lowest: 4, frets: shapes[last]!.frets })!.index).toBe(last);
  });

  test('"In another key, the first shape with the same lowest note is shown"', () => {
    const chosen = guitarShapes(ch('C'), 'E')[0]!.frets;
    const v = guitarVoicing(ch('D'), { lowest: 4, frets: chosen });
    expect(pc(v!.lowest)).toBe(pc('F#'));
    expect(v!.index).toBe(0);
    expect(v!.shapes).toEqual(guitarShapes(ch('D'), 'F#'));
  });

  test('a chosen shape that no longer fits gives the first shape with that lowest note', () => {
    const v = guitarVoicing(ch('C'), { lowest: 7, frets: [x, x, x, x, x, 3] });
    expect(pc(v!.lowest)).toBe(7);
    expect(v!.index).toBe(0);
  });

  test('"or the usual shape if there is none"', () => {
    let tried = 0;
    for (const root of ROOTS) {
      for (const suffix of SUFFIXES) {
        const chord = ch(root, suffix);
        for (const note of lowestNotes(chord)) {
          if (guitarShapes(chord, note).length > 0) continue;
          tried++;
          expect({ chord: label(chord), note, ...shown(chord, { lowest: aboveRoot(chord, note) }) }).toEqual({
            chord: label(chord),
            note,
            ...shown(chord),
          });
        }
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  test('"A chord that is written with a bass note keeps it. Only its guitar shape can be chosen"', () => {
    const chord = ch('C', '', 'E');
    const shapes = guitarShapes(chord);
    expect(shapes.length).toBeGreaterThan(1);
    const v = guitarVoicing(chord, { lowest: 7 });
    expect(pc(v!.lowest)).toBe(4);
    expect(v!.shapes).toEqual(shapes);
    expect(v!.index).toBe(0);
    expect(guitarVoicing(chord, { lowest: 7, frets: shapes[1]!.frets })!.index).toBe(1);
  });

  test('a written bass chord without a shape shows no shape, and unknown notes give null', () => {
    const none = ch('A#', 'dim', 'C#');
    if (guitarShapes(none).length === 0) expect(guitarVoicing(none)?.shapes ?? []).toEqual([]);
    for (const chord of [{ text: 'N.C.' }, ch('C', '2'), ch('C', '7alt')] as Chord[]) {
      expect(guitarVoicing(chord)).toBeNull();
      expect(guitarVoicing(chord, { lowest: 4 })).toBeNull();
    }
  });
});

const offsets = (keys: readonly { midi: number }[]) => keys.map((k) => k.midi - keys[0]!.midi);

// "The notes go upwards from the root in their order, each on the next key that plays it. With another
// lowest note, all others stand on the nearest keys above it."
function upwards(intervals: number[], lowest: number): number[] {
  if (mod(lowest) === 0) return intervals;
  return intervals.map((i) => mod(i - lowest)).sort((a, b) => a - b);
}

function namesMatchKeys(keys: Key[]): boolean {
  return keys.every((k) => pc(k.name) === mod(k.midi));
}

describe('pianoVoicing', () => {
  test('every lowest note of every chord stands as the rule says', () => {
    for (const root of ROOTS) {
      for (const suffix of SUFFIXES) {
        for (const interval of INTERVALS[suffix]!) {
          const keys = pianoVoicing(ch(root, suffix), { lowest: mod(interval) })!;
          expect({ root, suffix, interval, offsets: offsets(keys), lowest: mod(keys[0]!.midi), names: namesMatchKeys(keys) }).toEqual({
            root,
            suffix,
            interval,
            offsets: upwards(INTERVALS[suffix]!, mod(interval)),
            lowest: mod(pc(root) + interval),
            names: true,
          });
        }
      }
    }
  });

  test('without a choice the root is lowest', () => {
    const c = pianoVoicing(ch('C'))!;
    expect(c.map((k) => k.name)).toEqual(['C', 'E', 'G']);
    expect(offsets(c)).toEqual([0, 4, 7]);
    expect(offsets(pianoVoicing(ch('C', 'add9'))!)).toEqual([0, 4, 7, 14]);
  });

  test('worked examples: E G C, G C E and E G C D', () => {
    const e = pianoVoicing(ch('C'), { lowest: 4 })!;
    expect(e.map((k) => k.name)).toEqual(['E', 'G', 'C']);
    expect(offsets(e)).toEqual([0, 3, 8]);
    const g = pianoVoicing(ch('C'), { lowest: 7 })!;
    expect(g.map((k) => k.name)).toEqual(['G', 'C', 'E']);
    expect(offsets(g)).toEqual([0, 5, 9]);
    const add = pianoVoicing(ch('C', 'add9'), { lowest: 4 })!;
    expect(add.map((k) => k.name)).toEqual(['E', 'G', 'C', 'D']);
    expect(offsets(add)).toEqual([0, 3, 8, 10]);
  });

  test('"A bass note is added below them", on the nearest key, also when the choice says otherwise', () => {
    for (const root of ROOTS) {
      for (const bass of ROOTS) {
        const keys = pianoVoicing(ch(root, '', bass), { lowest: 4 })!;
        expect(keys).toHaveLength(4);
        expect(mod(keys[0]!.midi)).toBe(pc(bass));
        const gap = keys[1]!.midi - keys[0]!.midi;
        expect(gap).toBeGreaterThanOrEqual(1);
        expect(gap).toBeLessThanOrEqual(12);
        expect(mod(keys[1]!.midi)).toBe(pc(root));
        expect(offsets(keys.slice(1))).toEqual([0, 4, 7]);
      }
    }
  });

  test('null for unknown notes', () => {
    for (const chord of [{ text: 'N.C.' }, ch('C', '2'), ch('C', '7alt')] as Chord[]) expect(pianoVoicing(chord)).toBeNull();
  });
});

// Order-keeping matching of all notes of the shorter chord, every possibility tried.
function bruteMovement(a: readonly number[], b: readonly number[]): number {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const best = (i: number, from: number): number => {
    if (i === short.length) return 0;
    let min = Infinity;
    for (let j = from; j <= long.length - (short.length - i); j++) min = Math.min(min, Math.abs(short[i]! - long[j]!) + best(i + 1, j + 1));
    return min;
  };
  return best(0, 0);
}

describe('movement', () => {
  test('"the number of keys that the fingers move": C E G to C F A is 3', () => {
    expect(movement([60, 64, 67], [60, 65, 69])).toBe(3);
    expect(movement([60, 65, 69], [60, 64, 67])).toBe(3);
    expect(movement([60, 64, 67], [60, 64, 67])).toBe(0);
    expect(movement([60, 64, 67], [59, 62, 67])).toBe(3);
  });

  test('"A note that only one of them has doesn\'t count"', () => {
    expect(movement([60, 64, 67], [60, 64, 67, 70])).toBe(0);
    expect(movement([60, 64, 67, 70], [64, 67, 70])).toBe(0);
    expect(movement([55, 59, 62, 65], [60, 64, 67])).toBe(bruteMovement([55, 59, 62, 65], [60, 64, 67]));
    expect(movement([60], [48, 59, 72])).toBe(1);
  });

  test('chords of different sizes agree with trying every matching', () => {
    const next = random(7);
    const chord = () => {
      const notes = new Set<number>();
      const size = 1 + Math.floor(next() * 5);
      while (notes.size < size) notes.add(48 + Math.floor(next() * 30));
      return [...notes].sort((a, b) => a - b);
    };
    for (let i = 0; i < 500; i++) {
      const a = chord();
      const b = chord();
      expect({ a, b, moved: movement(a, b) }).toEqual({ a, b, moved: bruteMovement(a, b) });
    }
  });
});

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

type Played = { key: string; chord: Named; choice?: Inversion };
const play = (chord: Named, choice?: Inversion): Played => ({ key: chordKey(chord), chord, choice });

// Every position the rule allows, as MIDI numbers without the bass note.
function positions(p: Played, anchor: number, first: boolean): number[][] {
  const intervals = INTERVALS[p.chord.suffix]!;
  const chosen = p.chord.bass || !p.choice ? undefined : p.choice.lowest;
  const lows = chosen !== undefined ? [chosen] : first ? [0] : intervals.map(mod);
  return lows.flatMap((low) => {
    const shape = upwards(intervals, low);
    const found: number[][] = [];
    for (let start = anchor - 7; start <= anchor + 7; start++) {
      if (mod(start) !== mod(pc(p.chord.root) + low)) continue;
      if (first && start !== anchor) continue;
      found.push(shape.map((o) => start + o));
    }
    return found;
  });
}

function anchorOf(p: Played): number {
  return 60 + mod(pc(p.chord.root) + (p.chord.bass ? 0 : (p.choice?.lowest ?? 0)));
}

function leastMovement(played: Played[]): number {
  const keys = [...new Set(played.map((p) => p.key))];
  const distinct = keys.map((key) => played.find((p) => p.key === key)!);
  const anchor = anchorOf(distinct[0]!);
  const options = distinct.map((p, i) => positions(p, anchor, i === 0));
  const counts = new Map<string, number>();
  for (let i = 1; i < played.length; i++) {
    const a = keys.indexOf(played[i - 1]!.key);
    const b = keys.indexOf(played[i]!.key);
    if (a !== b) counts.set(`${Math.min(a, b)},${Math.max(a, b)}`, (counts.get(`${Math.min(a, b)},${Math.max(a, b)}`) ?? 0) + 1);
  }
  // For each chord, the steps to chords before it.
  const links = keys.map((_, b) =>
    keys.slice(0, b).flatMap((__, a) => {
      const count = counts.get(`${a},${b}`);
      if (!count) return [];
      return [{ a, cost: options[a]!.map((u) => options[b]!.map((v) => count * bruteMovement(u, v))) }];
    }),
  );
  let best = Infinity;
  const picked: number[] = [];
  const search = (i: number, total: number) => {
    if (total >= best) return;
    if (i === keys.length) {
      best = total;
      return;
    }
    for (let option = 0; option < options[i]!.length; option++) {
      let sum = total;
      for (const { a, cost } of links[i]!) sum += cost[picked[a]!]![option]!;
      picked[i] = option;
      search(i + 1, sum);
    }
  };
  search(0, 0);
  return best;
}

const upper = (p: Played, keys: Key[]) => keys.slice(p.chord.bass ? 1 : 0).map((k) => k.midi);

function totalOf(played: Played[], voicings: number[][]): number {
  let total = 0;
  for (let i = 1; i < played.length; i++) total += bruteMovement(voicings[i - 1]!, voicings[i]!);
  return total;
}

// What in the result breaks the rules about single chords.
function brokenRules(played: Played[], result: Map<string, Key[]>): string[] {
  const found: string[] = [];
  const first = played[0]!;
  const anchor = upper(first, result.get(first.key)!)[0]!;
  for (const p of played) {
    const keys = result.get(p.key);
    if (!keys) {
      found.push(`${label(p.chord)} is missing`);
      continue;
    }
    if (!namesMatchKeys(keys)) found.push(`${label(p.chord)}: names don't match the keys`);
    const notes = upper(p, keys);
    if (!positions(p, anchor, p.key === first.key).some((q) => JSON.stringify(q) === JSON.stringify(notes)))
      found.push(`${label(p.chord)}: ${notes.join()} is not allowed with anchor ${anchor}`);
    if (p.chord.bass) {
      const gap = notes[0]! - keys[0]!.midi;
      if (mod(keys[0]!.midi) !== pc(p.chord.bass) || gap < 1 || gap > 12) found.push(`${label(p.chord)}: bass ${keys[0]!.midi}`);
    }
  }
  return found;
}

const describeSong = (played: Played[]) => played.map((p) => label(p.chord) + (p.choice ? `(${p.choice.lowest})` : '')).join(' ');

function checkBest(played: Played[]) {
  const result = closePositions(played);
  const song = describeSong(played);
  expect({ song, broken: brokenRules(played, result) }).toEqual({ song, broken: [] });
  const total = totalOf(played, played.map((p) => upper(p, result.get(p.key)!)));
  expect({ song, total }).toEqual({ song, total: leastMovement(played) });
}

function randomSong(next: () => number, different: number, length: number): Played[] {
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)]!;
  const chords = new Map<string, Named>();
  while (chords.size < different) {
    const chord = ch(pick(ROOTS), pick(['', 'm', '7', 'm7', 'maj7', 'dim', 'sus4']));
    chords.set(label(chord), chord);
  }
  const list = [...chords.values()];
  const song = [...list];
  while (song.length < length) song.push(pick(list));
  return song.map((chord) => play(chord));
}

describe('closePositions', () => {
  test('nothing played gives nothing', () => {
    expect(closePositions([]).size).toBe(0);
  });

  test('"The first chord has its root at the bottom"', () => {
    for (const root of ROOTS) {
      const played = [play(ch(root, '7')), play(ch('C'))];
      expect(mod(closePositions(played).get(played[0]!.key)![0]!.midi)).toBe(pc(root));
    }
  });

  test('C F G C: F stands as C F A and G as B D G', () => {
    const played = [ch('C'), ch('F'), ch('G'), ch('C')].map((c) => play(c));
    const result = closePositions(played);
    expect(result.size).toBe(3);
    const base = result.get(played[0]!.key)![0]!.midi;
    const from = (i: number) => result.get(played[i]!.key)!.map((k) => [k.name, k.midi - base]);
    expect(from(0)).toEqual([['C', 0], ['E', 4], ['G', 7]]);
    expect(from(1)).toEqual([['C', 0], ['F', 5], ['A', 9]]);
    expect(from(2)).toEqual([['B', -1], ['D', 2], ['G', 7]]);
  });

  test('"at most seven keys higher or lower than it": also along a chain that drifts', () => {
    const played = ['C', 'E', 'Ab', 'C#', 'F', 'A', 'D', 'F#', 'Bb', 'Eb', 'G', 'B'].map((root) => play(ch(root)));
    expect(brokenRules(played, closePositions(played))).toEqual([]);
  });

  test('"Each chord gets one position for the whole song": one entry for G# and Ab', () => {
    const played = [ch('C'), ch('G#'), ch('F'), ch('Ab')].map((c) => play(c));
    expect(closePositions(played).size).toBe(3);
  });

  test('chords with unknown notes are missing', () => {
    const unknown: Chord = { text: 'N.C.' };
    const sure: Chord = ch('C', '2');
    const played = [
      { key: chordKey(unknown), chord: unknown },
      play(ch('F')),
      { key: chordKey(sure), chord: sure },
      play(ch('C')),
    ];
    const result = closePositions(played);
    expect([...result.keys()].sort()).toEqual([chordKey(ch('C')), chordKey(ch('F'))].sort());
    expect(mod(result.get(chordKey(ch('F')))![0]!.midi)).toBe(pc('F'));
  });

  test('"A chosen lowest note always stays"', () => {
    const songs = [
      [play(ch('C')), play(ch('F'), { lowest: 0 }), play(ch('G'), { lowest: 7 }), play(ch('C'))],
      [play(ch('C'), { lowest: 4 }), play(ch('F')), play(ch('G'), { lowest: 4 })],
      [play(ch('A', 'm')), play(ch('E', '7'), { lowest: 10 }), play(ch('D', 'm'), { lowest: 3 })],
    ];
    for (const played of songs) checkBest(played);
  });

  test('"A written bass note stands below the chord, on the nearest key ... and doesn\'t count"', () => {
    const songs = [
      [ch('C'), ch('C', '', 'E'), ch('F'), ch('G', '', 'B'), ch('C')],
      [ch('D', '', 'F#'), ch('G'), ch('A', '7', 'C#'), ch('D')],
      [ch('C'), ch('F', '', 'G'), ch('C', '', 'C'), ch('A', 'm', 'G')],
    ];
    for (const song of songs) checkBest(song.map((c) => play(c)));
  });

  test('a choice does not move the bass of a written bass chord', () => {
    const played = [play(ch('G')), play(ch('C', '', 'E'), { lowest: 7 })];
    const keys = closePositions(played).get(played[1]!.key)!;
    expect(mod(keys[0]!.midi)).toBe(4);
    expect(brokenRules(played, closePositions(played))).toEqual([]);
  });

  test('"With up to eight different chords, no other combination has less movement": up to 5', () => {
    const next = random(12345);
    for (let i = 0; i < 80; i++) {
      const different = 2 + (i % 4);
      checkBest(randomSong(next, different, different + Math.floor(next() * 7)));
    }
  });

  test('"With up to eight different chords ...": 6, 7 and 8', () => {
    const next = random(999);
    for (const different of [6, 7, 8, 8, 8]) checkBest(randomSong(next, different, different + 6));
  });

  test('"With more ... at least no single chord could stand better"', () => {
    const next = random(4242);
    for (const different of [10, 10, 11, 12, 14, 16]) {
      const played = randomSong(next, different, different * 2);
      const result = closePositions(played);
      const song = describeSong(played);
      expect({ song, broken: brokenRules(played, result) }).toEqual({ song, broken: [] });
      const voicings = played.map((p) => upper(p, result.get(p.key)!));
      const total = totalOf(played, voicings);
      const anchor = voicings[0]![0]!;
      const better: string[] = [];
      for (const p of new Map(played.map((q) => [q.key, q])).values()) {
        if (p.key === played[0]!.key) continue;
        for (const other of positions(p, anchor, false)) {
          const moved = totalOf(played, voicings.map((v, i) => (played[i]!.key === p.key ? other : v)));
          if (moved < total) better.push(`${label(p.chord)} as ${other.join()}: ${moved} < ${total}`);
        }
      }
      expect({ song, better }).toEqual({ song, better: [] });
    }
  });
});

describe('view settings for inversions', () => {
  const inversions = (value: unknown) => songViewPrefsSchema.parse(value).inversions;
  const none = { guitar: {}, piano: {}, inNames: false, close: false };

  test('defaults: no choices, both switches off', () => {
    expect(inversions({})).toEqual(none);
  });

  test('valid values are kept', () => {
    const value = {
      guitar: { a: { lowest: 0 }, b: { lowest: 11, frets: [null, 3, 2, 0, 1, 0] } },
      piano: { c: { lowest: 4 } },
      inNames: true,
      close: true,
    };
    expect(inversions({ inversions: value })).toEqual(value);
  });

  test('damaged containers fall back on their own', () => {
    for (const damaged of [null, 5, 'x']) {
      expect(inversions({ inversions: damaged })).toEqual(none);
      expect(inversions({ inversions: { guitar: damaged, piano: { a: { lowest: 3 } }, inNames: true } })).toEqual({
        ...none,
        piano: { a: { lowest: 3 } },
        inNames: true,
      });
      expect(inversions({ inversions: { piano: damaged, guitar: { a: { lowest: 3 } }, close: true } })).toEqual({
        ...none,
        guitar: { a: { lowest: 3 } },
        close: true,
      });
    }
    expect(inversions({ inversions: { inNames: 'yes', close: true } })).toEqual({ ...none, close: true });
    expect(inversions({ inversions: { inNames: true, close: 1 } })).toEqual({ ...none, inNames: true });
  });

  test('one damaged choice is left out and the others stay', () => {
    for (const damaged of [null, 7, 'E', {}, { lowest: 'E' }, { lowest: -1 }, { lowest: 12 }, { lowest: 1.5 }]) {
      for (const side of ['guitar', 'piano'] as const) {
        const result = inversions({ inversions: { [side]: { good: { lowest: 4 }, bad: damaged, other: { lowest: 7 } } } });
        expect({ damaged, side, choices: result[side] }).toEqual({
          damaged,
          side,
          choices: { good: { lowest: 4 }, other: { lowest: 7 } },
        });
      }
    }
  });
});
