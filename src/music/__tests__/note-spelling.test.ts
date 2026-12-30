// Tests written from PLAN.md, "Piano notes: as sheet music" and "Piano notes: pitch and names".
import { signatureOf, spell } from '@/music/note-spelling';

const C = 0, D = 1, E = 2, F = 3, G = 4, A = 5, B = 6;
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const NAMES = 'CDEFGAB';
const SHARPS = [F, C, G, D, A, E, B];
const FLATS = [B, E, A, D, G, C, F];

/** Signs of each key: positive for sharps, negative for flats. */
const KEYS: [string, number][] = [
  ['C', 0], ['G', 1], ['D', 2], ['A', 3], ['E', 4], ['B', 5], ['F#', 6], ['C#', 7],
  ['F', -1], ['Bb', -2], ['Eb', -3], ['Ab', -4], ['Db', -5], ['Gb', -6], ['Cb', -7],
  ['Am', 0], ['Em', 1], ['Bm', 2], ['F#m', 3], ['C#m', 4], ['G#m', 5], ['D#m', 6], ['A#m', 7],
  ['Dm', -1], ['Gm', -2], ['Cm', -3], ['Fm', -4], ['Bbm', -5], ['Ebm', -6], ['Abm', -7],
];

const altersOf = (signs: number) => {
  const alters = [0, 0, 0, 0, 0, 0, 0];
  const order = signs > 0 ? SHARPS : FLATS;
  for (let i = 0; i < Math.abs(signs); i++) alters[order[i]!] = Math.sign(signs);
  return alters;
};

/** The raised seventh step of each minor key; null where it would need a double sharp. */
const LEADING: Record<string, [letter: number, alter: number] | null> = {
  Am: [G, 1], Em: [D, 1], Bm: [A, 1], 'F#m': [E, 1], 'C#m': [B, 1], 'G#m': null, 'D#m': null, 'A#m': null,
  Dm: [C, 1], Gm: [F, 1], Cm: [B, 0], Fm: [E, 0], Bbm: [A, 0], Ebm: [D, 0], Abm: [G, 0],
};

const nameOf = (letter: number, alter: number) => NAMES[letter]! + (alter === 1 ? '#' : alter === -1 ? 'b' : '');
/** Steps below C0 are negative. */
const letterOf = (step: number) => ((step % 7) + 7) % 7;
const midiOf = (step: number, alter: number) => 12 * (Math.floor(step / 7) + 1) + NATURAL[letterOf(step)]! + alter;
const BOTH = ['sharp', 'flat'] as const;

describe('signatureOf', () => {
  test.each(KEYS)('%s has %i signs', (key, signs) => {
    const signature = signatureOf(key);
    expect([...signature.alters]).toEqual(altersOf(signs));
    expect([...signature.letters]).toEqual((signs > 0 ? SHARPS : FLATS).slice(0, Math.abs(signs)));
    if (signs !== 0) expect(signature.sign).toBe(signs > 0 ? 'sharp' : 'flat');
    const leading = LEADING[key] ?? null;
    expect(signature.leading).toEqual(leading && { letter: leading[0], alter: leading[1] });
  });

  test('"Without a key there is no signature"', () => {
    const signature = signatureOf(undefined);
    expect([...signature.alters]).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect([...signature.letters]).toEqual([]);
    expect(signature.leading).toBeNull();
  });

  test.each<[string, string]>([
    ['G#', 'Ab'], ['D#', 'Eb'], ['A#', 'Bb'], ['E#', 'F'], ['B#', 'C'], ['Fb', 'E'],
    ['E#m', 'Fm'], ['B#m', 'Cm'], ['Fbm', 'Em'], ['Cbm', 'Bm'], ['Gbm', 'F#m'], ['Dbm', 'C#m'],
  ])('"A key with more than seven signs is written as its simpler twin": %s as %s', (key, twin) => {
    expect(signatureOf(key)).toEqual(signatureOf(twin));
  });
});

describe('spell', () => {
  test.each(KEYS)('%s: "A pitch that belongs to the key is spelled as in the key signature"', (key, signs) => {
    const alters = altersOf(signs);
    for (const accidentals of BOTH) {
      for (let letter = 0; letter < 7; letter++) {
        const alter = alters[letter]!;
        // The written octave is that of the letter: B#3 sounds as C4, Cb4 as B3.
        const midi = 60 + NATURAL[letter]! + alter;
        expect(spell(midi, signatureOf(key), accidentals)).toEqual({
          step: 28 + letter, letter, alter, name: nameOf(letter, alter),
        });
      }
    }
  });

  test.each(Object.entries(LEADING).filter(([, leading]) => leading !== null))(
    '%s: the leading note is the raised seventh step',
    (key, leading) => {
      const [letter, alter] = leading!;
      for (const accidentals of BOTH) {
        expect(spell(60 + NATURAL[letter]! + alter, signatureOf(key), accidentals)).toEqual({
          step: 28 + letter, letter, alter, name: nameOf(letter, alter),
        });
      }
    },
  );

  test.each<[string, number, string]>([
    ['G#m', 67, 'G'], // not F double sharp
    ['D#m', 62, 'D'], // not C double sharp
    ['A#m', 69, 'A'], // not G double sharp
  ])('%s: no double sharp for the leading note, midi %i is %s', (key, midi, name) => {
    for (const accidentals of BOTH) expect(spell(midi, signatureOf(key), accidentals).name).toBe(name);
  });

  test.each<[string | undefined, number, 'sharp' | 'flat', number, string]>([
    ['Dm', 61, 'flat', 28, 'C#'], // the example of the rule
    ['F#', 65, 'flat', 30, 'E#'], // the example of the rule
    [undefined, 60, 'sharp', 28, 'C'],
    [undefined, 61, 'sharp', 28, 'C#'],
    [undefined, 61, 'flat', 29, 'Db'],
    [undefined, 70, 'sharp', 33, 'A#'],
    [undefined, 70, 'flat', 34, 'Bb'],
    ['Gb', 59, 'sharp', 28, 'Cb'], // Cb4 sounds as B3
    ['Cb', 59, 'flat', 28, 'Cb'],
    ['Ebm', 59, 'sharp', 28, 'Cb'],
    ['C#', 60, 'flat', 27, 'B#'], // B#3 sounds as C4
    ['C#m', 72, 'flat', 34, 'B#'],
    ['C', 59, 'flat', 27, 'B'],
    ['C', 65, 'sharp', 31, 'F'],
    ['G', 65, 'sharp', 31, 'F'], // natural against the signature
    ['F', 71, 'flat', 34, 'B'],
    ['C', 61, 'flat', 29, 'Db'], // "as the other names of the song do"
    ['G', 63, 'flat', 30, 'Eb'],
    ['F', 66, 'sharp', 31, 'F#'],
  ])('key %s, midi %i, %ss: step %i, %s', (key, midi, accidentals, step, name) => {
    const alter = name.endsWith('#') ? 1 : name.length > 1 ? -1 : 0;
    expect(spell(midi, signatureOf(key), accidentals)).toEqual({ step, letter: step % 7, alter, name });
  });

  test.each([undefined, 'C', 'C#', 'Cb', 'F#', 'Gb', 'Am', 'G#m', 'C#m', 'Abm', 'Dm', 'B#', 'Fb'])(
    'key %s: every midi number 0 to 127 is spelled as a pitch that gives it back',
    (key) => {
      const signature = signatureOf(key);
      for (const accidentals of BOTH) {
        for (let midi = 0; midi <= 127; midi++) {
          const { step, letter, alter, name } = spell(midi, signature, accidentals);
          expect([midi, midiOf(step, alter)]).toEqual([midi, midi]);
          expect(letter).toBe(letterOf(step));
          expect([-1, 0, 1]).toContain(alter);
          expect(name).toBe(nameOf(letter, alter));
        }
      }
    },
  );
});
