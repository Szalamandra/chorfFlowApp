// Written from the rules in PLAN.md ("Song model" > "Rules"), not from the code.
import { formatChord, parseChord } from '@/music/chord';
import { editLineText } from '@/music/edit-line';
import { layoutLine } from '@/music/layout';
import { chooseAccidentals, pitchOf, transposeChord, transposeKey } from '@/music/transpose';
import type { Chord } from '@/song/schema';

const ch = (root: string, suffix = '', bass?: string): Chord =>
  bass === undefined ? { root, suffix } : { root, suffix, bass };

// ---------------------------------------------------------------------------
// Chords
// ---------------------------------------------------------------------------

describe('Chords: parsing', () => {
  test.each(['', ' ', '   ', '\t', '\n'])('blank input %j gives null', (input) => {
    expect(parseChord(input)).toBeNull();
    expect(parseChord(input, 'hungarian')).toBeNull();
  });

  test.each<[string, Chord]>([
    ['C', ch('C')],
    ['Am', ch('A', 'm')],
    ['F#', ch('F#')],
    ['Bb', ch('Bb')],
    ['B', ch('B')],
    ['B7', ch('B', '7')],
    ['C#m7/G#', ch('C#', 'm7', 'G#')],
    ['D/F#', ch('D', '', 'F#')],
    ['Ebmaj7/Bb', ch('Eb', 'maj7', 'Bb')],
  ])('%s is split into root, suffix and bass', (input, expected) => {
    expect(parseChord(input)).toEqual(expected);
  });

  test.each(['maj7#11', '7(b9)', 'm7b5', 'sus4', 'add9', 'dim7', 'aug', '13'])(
    'the suffix %s is kept as typed',
    (suffix) => {
      expect(parseChord(`G${suffix}`)).toEqual(ch('G', suffix));
      expect(parseChord(`G${suffix}/D`)).toEqual(ch('G', suffix, 'D'));
    },
  );

  test('input is trimmed', () => {
    expect(parseChord('  Am7  ')).toEqual(ch('A', 'm7'));
    expect(parseChord('\tN.C.\n')).toEqual({ text: 'N.C.' });
  });

  test('sharp and flat signs in root and bass are stored as # and b', () => {
    expect(parseChord('C\u266F')).toEqual(ch('C#'));
    expect(parseChord('B\u266D')).toEqual(ch('Bb'));
    expect(parseChord('F\u266Fm7/C\u266F')).toEqual(ch('F#', 'm7', 'C#'));
    expect(parseChord('E\u266D/B\u266D')).toEqual(ch('Eb', '', 'Bb'));
  });

  test.each(['N.C.', 'Coda', 'Chorus', 'Bridge', 'End', 'Fine', 'x2', '%'])(
    'anything else, including words that only start with a chord letter, is kept as text: %s',
    (input) => {
      expect(parseChord(input)).toEqual({ text: input });
    },
  );

  test('English is the default naming', () => {
    expect(parseChord('B')).toEqual(parseChord('B', 'english'));
    expect(parseChord('B')).toEqual(ch('B'));
    expect(parseChord('H7')).toEqual({ text: 'H7' });
  });
});

describe('Chords: Hungarian naming', () => {
  test.each<[string, Chord]>([
    ['H7', ch('B', '7')],
    ['H', ch('B')],
    ['Hm', ch('B', 'm')],
    ['B', ch('Bb')],
    ['Bb', ch('Bb')],
    ['Bm', ch('Bb', 'm')],
    ['Bbm', ch('Bb', 'm')],
    ['B\u266D', ch('Bb')],
    ['G/H', ch('G', '', 'B')],
    ['C/B', ch('C', '', 'Bb')],
    ['C/Bb', ch('C', '', 'Bb')],
    ['F#', ch('F#')],
    ['Am', ch('A', 'm')],
  ])('typing %s stores the English spelling', (input, expected) => {
    expect(parseChord(input, 'hungarian')).toEqual(expected);
  });
});

describe('Chords: display', () => {
  test.each<[Chord, string, string]>([
    [ch('B', '7'), 'B7', 'H7'],
    [ch('Bb'), 'Bb', 'B'],
    [ch('Bb', 'm'), 'Bbm', 'Bm'],
    [ch('G', '', 'B'), 'G/B', 'G/H'],
    [ch('C', '', 'Bb'), 'C/Bb', 'C/B'],
    [ch('C#', 'm7', 'G#'), 'C#m7/G#', 'C#m7/G#'],
    [ch('A#'), 'A#', 'A#'],
    [ch('A', 'm'), 'Am', 'Am'],
    [ch('G', 'maj7#11'), 'Gmaj7#11', 'Gmaj7#11'],
  ])('%j', (chord, english, hungarian) => {
    expect(formatChord(chord)).toBe(english);
    expect(formatChord(chord, 'english')).toBe(english);
    expect(formatChord(chord, 'hungarian')).toBe(hungarian);
  });

  test.each(['N.C.', 'Coda', 'Bridge', 'H7', 'B', 'x2'])('text chord %s is shown as typed', (text) => {
    expect(formatChord({ text })).toBe(text);
    expect(formatChord({ text }, 'hungarian')).toBe(text);
  });
});

// ---------------------------------------------------------------------------
// Transpose
// ---------------------------------------------------------------------------

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const pitches = (chord: Chord) => {
  if ('text' in chord) return chord.text;
  return {
    root: pitchOf(chord.root),
    suffix: chord.suffix,
    bass: chord.bass === undefined ? null : pitchOf(chord.bass),
  };
};

describe('Transpose: pitchOf', () => {
  test('counts 0 for C to 11 for B in both spellings', () => {
    SHARPS.forEach((note, i) => expect(pitchOf(note)).toBe(i));
    FLATS.forEach((note, i) => expect(pitchOf(note)).toBe(i));
  });

  test('handles spellings across the octave edge', () => {
    expect(pitchOf('B#')).toBe(0);
    expect(pitchOf('Cb')).toBe(11);
    expect(pitchOf('E#')).toBe(5);
    expect(pitchOf('Fb')).toBe(4);
  });
});

describe('Transpose: keys use the name with fewer sharps or flats', () => {
  test.each<[string, number, string]>([
    ['C', 1, 'Db'],
    ['C', 2, 'D'],
    ['C', 3, 'Eb'],
    ['C', 4, 'E'],
    ['C', 5, 'F'],
    ['C', 7, 'G'],
    ['C', 8, 'Ab'],
    ['C', 9, 'A'],
    ['C', 10, 'Bb'],
    ['C', 11, 'B'],
    ['C', -1, 'B'],
    ['C', 12, 'C'],
    ['C', -12, 'C'],
    ['Bb', 2, 'C'],
    ['Am', 1, 'Bbm'],
    ['Am', 2, 'Bm'],
    ['Am', 3, 'Cm'],
    ['Am', 4, 'C#m'],
    ['Am', 5, 'Dm'],
    ['Am', 7, 'Em'],
    ['Am', 8, 'Fm'],
    ['Am', 9, 'F#m'],
    ['Am', 10, 'Gm'],
    ['Am', -1, 'G#m'],
    ['Am', 12, 'Am'],
  ])('%s by %i is %s', (key, semitones, expected) => {
    expect(transposeKey(key, semitones)).toBe(expected);
  });
});

describe('Transpose: chords', () => {
  test('follows the requested accidentals', () => {
    expect(transposeChord(ch('C'), 1, 'sharp')).toEqual(ch('C#'));
    expect(transposeChord(ch('C'), 1, 'flat')).toEqual(ch('Db'));
    expect(transposeChord(ch('A', 'm'), -1, 'sharp')).toEqual(ch('G#', 'm'));
    expect(transposeChord(ch('A', 'm'), -1, 'flat')).toEqual(ch('Ab', 'm'));
    expect(transposeChord(ch('E'), 1, 'sharp')).toEqual(ch('F'));
    expect(transposeChord(ch('C'), -1, 'flat')).toEqual(ch('B'));
    expect(transposeChord(ch('B'), 1, 'sharp')).toEqual(ch('C'));
  });

  test('bass notes move too', () => {
    expect(transposeChord(ch('C', '', 'E'), 2, 'sharp')).toEqual(ch('D', '', 'F#'));
    expect(transposeChord(ch('C', '', 'E'), 1, 'flat')).toEqual(ch('Db', '', 'F'));
    expect(transposeChord(ch('C#', 'm7', 'G#'), -1, 'sharp')).toEqual(ch('C', 'm7', 'G'));
    expect(transposeChord(ch('G', '', 'B'), 1, 'sharp')).toEqual(ch('G#', '', 'C'));
  });

  test.each(['maj7#11', '7(b9)', 'm7b5', 'sus4', 'add9'])('suffix %s is kept', (suffix) => {
    expect(transposeChord(ch('G', suffix, 'D'), 2, 'sharp')).toEqual(ch('A', suffix, 'E'));
  });

  test.each(['N.C.', 'Coda', 'C?', 'x2'])('text chord %s never changes', (text) => {
    for (let n = -12; n <= 12; n++) {
      expect(transposeChord({ text }, n, 'sharp')).toEqual({ text });
      expect(transposeChord({ text }, n, 'flat')).toEqual({ text });
    }
  });

  test.each([0, 12, -12, 24, -24])('by %i the chord stays exactly as written', (n) => {
    const written: Chord[] = [
      ch('Cb'),
      ch('B#', 'm'),
      ch('E#', '7'),
      ch('Fb'),
      ch('C#', 'm7', 'G#'),
      ch('Db', '', 'Ab'),
      ch('Cb', '', 'Gb'),
    ];
    for (const chord of written) {
      expect(transposeChord(chord, n, 'sharp')).toEqual(chord);
      expect(transposeChord(chord, n, 'flat')).toEqual(chord);
    }
  });

  test('up and back by 1 to 12 steps returns the same pitches', () => {
    for (const names of [SHARPS, FLATS]) {
      for (const accidentals of ['sharp', 'flat'] as const) {
        names.forEach((root, i) => {
          const chord = ch(root, 'm7', names[(i + 7) % 12]);
          for (let n = 1; n <= 12; n++) {
            const up = transposeChord(chord, n, accidentals);
            const back = transposeChord(up, -n, accidentals);
            expect(pitches(back)).toEqual(pitches(chord));
          }
        });
      }
    }
  });

  test('twelve single steps go all the way round', () => {
    for (const accidentals of ['sharp', 'flat'] as const) {
      let chord = ch('C', 'maj7', 'E');
      for (let n = 1; n <= 12; n++) {
        chord = transposeChord(chord, 1, accidentals);
        expect(pitches(chord)).toEqual({ root: n % 12, suffix: 'maj7', bass: (4 + n) % 12 });
      }
    }
  });

  test('does not change the stored chord', () => {
    const chord = ch('C', 'm', 'G');
    transposeChord(chord, 3, 'flat');
    expect(chord).toEqual(ch('C', 'm', 'G'));
  });
});

describe('Transpose: sharp or flat', () => {
  const flats: Chord[] = [ch('Bb'), ch('Eb'), ch('F')];
  const sharps: Chord[] = [ch('F#'), ch('C#', 'm'), ch('G')];

  test.each<[string, number, 'sharp' | 'flat']>([
    ['C', 1, 'flat'], // Db
    ['C', 2, 'sharp'], // D
    ['C', 5, 'flat'], // F
    ['C', 7, 'sharp'], // G
    ['C', 10, 'flat'], // Bb
    ['C', -1, 'sharp'], // B
    ['G', -2, 'flat'], // F
    ['Am', 1, 'flat'], // Bbm
    ['Am', 2, 'sharp'], // Bm
    ['Am', 5, 'flat'], // Dm
    ['Am', 7, 'sharp'], // Em
  ])('%s by %i follows the new key: %s', (key, semitones, expected) => {
    expect(chooseAccidentals(key, semitones, flats)).toBe(expected);
    expect(chooseAccidentals(key, semitones, sharps)).toBe(expected);
  });

  test.each<[string | undefined, number]>([
    ['D', -2], // new key C
    ['Bb', 2], // new key C
    ['Bm', -2], // new key Am
    ['Gm', 2], // new key Am
    [undefined, 1],
    [undefined, -3],
  ])('key %s by %i follows what the song uses most, sharps win a tie', (key, semitones) => {
    expect(chooseAccidentals(key, semitones, flats)).toBe('flat');
    expect(chooseAccidentals(key, semitones, sharps)).toBe('sharp');
    expect(chooseAccidentals(key, semitones, [ch('Bb'), ch('Eb'), ch('Ab'), ch('F#')])).toBe('flat');
    expect(chooseAccidentals(key, semitones, [ch('F#'), ch('C#'), ch('G#'), ch('Bb')])).toBe('sharp');
    expect(chooseAccidentals(key, semitones, [ch('Bb'), ch('F#')])).toBe('sharp');
    expect(chooseAccidentals(key, semitones, [ch('C'), ch('G')])).toBe('sharp');
    expect(chooseAccidentals(key, semitones, [{ text: 'N.C.' }])).toBe('sharp');
    expect(chooseAccidentals(key, semitones, [])).toBe('sharp');
  });
});

// ---------------------------------------------------------------------------
// Editing lyrics under chords
// ---------------------------------------------------------------------------

type TestLine = {
  type: 'lyric';
  id: string;
  text: string;
  chords: { id: string; at: number; chord: Chord }[];
};

const line = (text: string, ...ats: number[]): TestLine => ({
  type: 'lyric',
  id: 'line-1',
  text,
  chords: ats.map((at, i) => ({ id: `c${i}`, at, chord: ch('C', String(i)) })),
});

/** Positions listed in the order the chords were given to line(). */
const positions = (result: TestLine) =>
  [...result.chords].sort((a, b) => a.id.localeCompare(b.id)).map((c) => c.at);

describe('Editing: inserting', () => {
  // "abcdef" with chords on a (0), c (2), f (5) and after the last letter (6).
  const base = () => line('abcdef', 0, 2, 5, 6);

  test.each<[string, string, number, number[]]>([
    ['at the start, directly before a chord letter', 'Xabcdef', 1, [1, 3, 6, 7]],
    ['directly before a chord letter', 'abXcdef', 3, [0, 3, 6, 7]],
    ['directly after a chord letter', 'abcXdef', 4, [0, 2, 6, 7]],
    ['before the last letter', 'abcdeXf', 6, [0, 2, 6, 7]],
    ['at the end, the chord after the last letter stays', 'abcdefX', 7, [0, 2, 5, 6]],
    ['pasting before a chord', 'abXYZcdef', 5, [0, 5, 8, 9]],
    ['pasting at the end', 'abcdefXYZ', 9, [0, 2, 5, 6]],
    ['pasting at the start', 'XYZabcdef', 3, [3, 5, 8, 9]],
  ])('%s', (_name, newText, cursor, expected) => {
    for (const result of [editLineText(base(), newText, cursor), editLineText(base(), newText)]) {
      expect(result.text).toBe(newText);
      expect(positions(result)).toEqual(expected);
    }
  });

  test('a chord-only line keeps its chords at the start when words are typed', () => {
    const result = editLineText(line('', 0, 0, 0), 'hello', 5);
    expect(result.text).toBe('hello');
    expect(positions(result)).toEqual([0, 0, 0]);
  });

  test('several chords in one place move together', () => {
    expect(positions(editLineText(line('abcd', 2, 2, 2), 'aXbcd', 2))).toEqual([3, 3, 3]);
  });
});

describe('Editing: deleting', () => {
  const base = () => line('abcdefgh', 0, 3, 5, 8);

  test.each<[string, string, number, number[]]>([
    ['before a chord', 'acdefgh', 1, [0, 2, 4, 7]],
    ['the letter directly before a chord letter', 'abdefgh', 2, [0, 2, 4, 7]],
    ['the chord letter itself', 'abcefgh', 3, [0, 3, 4, 7]],
    ['after a chord', 'abcdegh', 5, [0, 3, 5, 7]],
    ['a range holding chords', 'abgh', 2, [0, 2, 2, 4]],
    ['the first letter', 'bcdefgh', 0, [0, 2, 4, 7]],
    ['the last letter', 'abcdefg', 7, [0, 3, 5, 7]],
    ['the end of the line', 'abcd', 4, [0, 3, 4, 4]],
    ['the start of the line', 'efgh', 0, [0, 0, 1, 4]],
  ])('%s', (_name, newText, cursor, expected) => {
    for (const result of [editLineText(base(), newText, cursor), editLineText(base(), newText)]) {
      expect(result.text).toBe(newText);
      expect(positions(result)).toEqual(expected);
    }
  });

  test('emptying the whole line puts every chord at 0', () => {
    const result = editLineText(base(), '', 0);
    expect(result.text).toBe('');
    expect(positions(result)).toEqual([0, 0, 0, 0]);
  });
});

describe('Editing: replacing and pasting over', () => {
  const base = () => line('abcdefgh', 0, 3, 5, 8);

  test.each<[string, string, number, number[]]>([
    ['a range before the chords', 'aXYZcdefgh', 4, [0, 5, 7, 10]],
    ['a range holding a chord, longer text', 'abXYZWfgh', 6, [0, 2, 6, 9]],
    ['a range holding two chords, shorter text', 'abXgh', 3, [0, 2, 2, 5]],
    ['a range starting on a chord letter', 'abcXfgh', 4, [0, 3, 4, 7]],
    ['a range after the middle chords', 'abcdefXYZ', 9, [0, 3, 5]],
    ['the whole line', 'XY', 2, [0, 0, 0]],
  ])('%s', (_name, newText, cursor, expected) => {
    const result = editLineText(base(), newText, cursor);
    expect(result.text).toBe(newText);
    // Where the chord after the last letter goes is not stated when the end of the
    // line is replaced, so those cases list only the first three chords.
    expect(positions(result).slice(0, expected.length)).toEqual(expected);
  });
});

describe('Editing: identical letters and the cursor', () => {
  test.each<[number, number]>([
    [1, 3],
    [2, 3],
    [3, 3],
    [4, 2],
    [5, 2],
  ])('typing "a" into "aaaa" with the cursor then at %i moves the chord to %i', (cursor, at) => {
    expect(positions(editLineText(line('aaaa', 2), 'aaaaa', cursor))).toEqual([at]);
  });

  test.each<[number, number]>([
    [0, 1],
    [1, 1],
    [2, 2],
    [3, 2],
  ])('deleting an "a" from "aaaa" with the cursor then at %i leaves the chord at %i', (cursor, at) => {
    expect(positions(editLineText(line('aaaa', 2), 'aaa', cursor))).toEqual([at]);
  });

  test('a repeated word typed before the chorded one', () => {
    expect(positions(editLineText(line('la la', 3), 'la la la', 3))).toEqual([6]);
  });
});

describe('Editing: letters are visible characters', () => {
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';

  test('typing an emoji moves a chord by one', () => {
    const result = editLineText(line('abc', 1, 3), `a${family}bc`, 2);
    expect(positions(result)).toEqual([2, 4]);
  });

  test('deleting an emoji moves a chord by one', () => {
    const result = editLineText(line(`a${family}bc`, 2, 4), 'abc', 1);
    expect(positions(result)).toEqual([1, 3]);
  });

  test('an accented letter counts as one', () => {
    const result = editLineText(line('\u00E1rv\u00EDz', 3), '\u0151\u00E1rv\u00EDz', 1);
    expect(positions(result)).toEqual([4]);
  });

  test('text with separate accents is stored as NFC and counted by letter', () => {
    const result = editLineText(line('ab', 1), 'ae\u0301b', 2);
    expect(result.text).toBe('a\u00E9b');
    expect(positions(result)).toEqual([2]);
  });

  test('adding a separate accent to a chord letter keeps the chord on it', () => {
    const result = editLineText(line('cafe', 3, 4), 'cafe\u0301', 4);
    expect(result.text).toBe('caf\u00E9');
    expect(positions(result)).toEqual([3, 4]);
  });
});

describe('Editing: nothing is lost', () => {
  test('keeps extra properties and does not change the input', () => {
    const input = line('abcdef', 0, 3, 6);
    const before = JSON.parse(JSON.stringify(input));
    const result = editLineText(input, 'aXbf', 2);
    expect(input).toEqual(before);
    expect(result.id).toBe('line-1');
    expect(result.type).toBe('lyric');
    for (const old of before.chords) {
      expect(result.chords.find((c) => c.id === old.id)?.chord).toEqual(old.chord);
    }
  });

  test('an unchanged text moves nothing', () => {
    expect(positions(editLineText(line('hello', 0, 2, 5), 'hello', 3))).toEqual([0, 2, 5]);
  });

  test('no edit ever loses a chord or puts one outside the line', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    const lines = [[], ['a'], ['a', 'a', ' ', 'a', 'a'], ['\u00E9', family, ' ', 'b', 'a', 'b']];
    const inserts = [[], ['a'], [' '], ['a', 'a'], [family], ['x', 'y', 'z', ' ', 'a', 'b', 'a']];
    const failures: string[] = [];

    for (const letters of lines) {
      const length = letters.length;
      const ats = [0, 0, Math.floor(length / 2), Math.floor(length / 2), Math.max(length - 1, 0), length];
      const ids = ats.map((_, i) => `c${i}`);
      for (let start = 0; start <= length; start++) {
        for (let end = start; end <= length; end++) {
          for (const insert of inserts) {
            const next = [...letters.slice(0, start), ...insert, ...letters.slice(end)];
            for (const cursor of [start + insert.length, undefined]) {
              const result = editLineText(line(letters.join(''), ...ats), next.join(''), cursor);
              const found = result.chords.map((c) => c.id).sort();
              const inside = result.chords.every(
                (c) => Number.isInteger(c.at) && c.at >= 0 && c.at <= next.length,
              );
              if (result.text !== next.join('') || found.join() !== ids.join() || !inside) {
                failures.push(JSON.stringify({ letters, start, end, insert, cursor, result }));
              }
            }
          }
        }
      }
    }

    expect(failures.slice(0, 5)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Tight chords
// ---------------------------------------------------------------------------

const segmentsOf = (text: string, ...chords: [number, string][]) =>
  layoutLine(
    text,
    chords.map(([at, name]) => ({ at, name })),
  ).flat();

const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';

// Each case: the letters of a line and the chords on it.
const layoutCases: [string, string[], [number, string][]][] = [
  ['empty line without chords', [], []],
  ['chord-only line', [], [[0, 'C'], [0, 'G'], [0, 'Am']]],
  ['words without chords', Array.from('just some words'), []],
  ['one word split by neighbouring chords', Array.from('melody'), [[3, 'B7'], [4, 'Em']]],
  ['chords at both ends', Array.from('hello world'), [[0, 'C'], [11, 'G']]],
  ['chord on a space', Array.from('one two'), [[3, 'Dm']]],
  ['chord on the first letter of a word', Array.from('one two'), [[0, 'C'], [4, 'Dm']]],
  ['several chords in one place', Array.from('abc def'), [[4, 'C'], [4, 'G'], [4, 'D']]],
  ['several chords after the last letter', Array.from('abc'), [[3, 'C'], [3, 'G']]],
  ['long names on every letter', Array.from('ab cd'), [
    [0, 'C#m7/G#'],
    [1, 'Ebmaj7/Bb'],
    [2, 'F#m7b5'],
    [3, 'Gsus4'],
    [4, 'Am'],
  ]],
  ['double and outer spaces', Array.from('  a  b  '), [[2, 'C'], [5, 'G']]],
  ['accented letters', Array.from('\u00E1rv\u00EDzt\u0171r\u0151 t\u00FCk\u00F6r'), [[4, 'C'], [6, 'G']]],
  ['emoji', ['a', family, 'b', ' ', family], [[1, 'C'], [2, 'G'], [4, 'D']]],
  ['real hyphens in the lyrics', Array.from('la-la-la'), [[3, 'C'], [6, 'G']]],
];

describe('Tight chords: layout', () => {
  describe.each(layoutCases)('%s', (_name, letters, chords) => {
    const text = letters.join('');

    test('segment texts give the original text', () => {
      expect(segmentsOf(text, ...chords).map((s) => s.text).join('')).toBe(text);
    });

    test('every chord appears once, in order, above its letter', () => {
      let before = '';
      const placed: [string, string][] = [];
      for (const segment of segmentsOf(text, ...chords)) {
        if (segment.chord !== null) placed.push([before, segment.chord]);
        before += segment.text;
      }
      expect(placed).toEqual(chords.map(([at, name]) => [letters.slice(0, at).join(''), name]));
    });

    test('joins is never true between words', () => {
      const words = layoutLine(
        text,
        chords.map(([at, name]) => ({ at, name })),
      );
      for (const word of words) {
        expect(word.at(-1)?.joins ?? false).toBe(false);
      }
      const segments = words.flat();
      segments.forEach((segment, i) => {
        if (!segment.joins) return;
        const before = segments.slice(0, i + 1).map((s) => s.text).join('');
        const after = segments.slice(i + 1).map((s) => s.text).join('');
        expect(before).toMatch(/\S$/);
        expect(after).toMatch(/^\S/);
      });
    });
  });

  test('chords are ordered by position, not by their place in the array', () => {
    const found = segmentsOf('one two', [4, 'G'], [0, 'C']).filter((s) => s.chord !== null);
    expect(found.map((s) => s.chord)).toEqual(['C', 'G']);
  });

  test('chords on neighbouring letters inside a word do not overhang and do join', () => {
    const segments = segmentsOf('melody', [3, 'B7'], [4, 'Em']);
    const first = segments.find((s) => s.chord === 'B7');
    expect(first).toMatchObject({ text: 'o', overhang: false, joins: true });
    expect(segments[0]).toMatchObject({ chord: null, text: 'mel', joins: true });
  });

  test.each(['extraordinarily', 'extraordinarily long words'])(
    'a short chord over "%s" never needs a gap',
    (text) => {
      for (const segment of segmentsOf(text, [0, 'C'])) {
        expect(segment.joins && !segment.overhang).toBe(false);
      }
    },
  );

  test('hyphens are only drawn, never put into the text', () => {
    const segments = segmentsOf('melody time', [3, 'C#m7/G#'], [4, 'Ebmaj7/Bb'], [5, 'F#m7b5']);
    expect(segments.map((s) => s.text).join('')).toBe('melody time');
    for (const segment of segments) expect(segment.text).not.toContain('-');
  });
});
