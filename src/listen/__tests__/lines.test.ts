import { findLines, singable } from '@/listen/lines';
import { ALPHABET, wordsOf } from '@/listen/words';
import type { SongDoc } from '@/song/schema';

const FRAME = 0.02;

const song = (...sections: string[][]): SongDoc => ({
  schemaVersion: 4,
  id: '00000000-0000-4000-8000-000000000000',
  meta: { title: 'T', kind: 'lyrics', timeSignature: { beats: 4, unit: 4 }, capo: 0, links: [], notes: '' },
  sections: sections.map((lines, s) => ({ id: `s${s}`, label: `Part ${s}`, blocks: lines.map((text, i) => ({ type: 'lyric', id: `${s}.${i}`, text, chords: [] })) })),
});

/** What the word model would hear. A number is a pause in seconds, and "~…" is a sound that fits no line. */
function sing(parts: (string | number)[], { clear = 0.9, seed = 1 } = {}) {
  let state = seed;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const rows: number[][] = [];
  const add = (letter: number, share: number) => {
    const others = (1 - share) / (ALPHABET.length - 1);
    rows.push(ALPHABET.map((_, i) => Math.log(i === letter ? share : others)));
  };
  const rest = (frames: number, share: number) => {
    for (let i = 0; i < frames; i++) add(0, share);
  };
  const starts: number[] = [];
  for (const part of parts) {
    if (typeof part === 'number') {
      rest(Math.round(part / FRAME), 0.999);
      continue;
    }
    const isOther = part.startsWith('~');
    if (!isOther) starts.push(rows.length * FRAME);
    wordsOf(part).forEach(({ letters }, w) => {
      if (w > 0) {
        rest(3, 0.98);
        add(1, 0.9);
        rest(3, 0.98);
      }
      for (const letter of letters) {
        // Now and then another letter is heard than the one that is sung.
        const heard = isOther || random() > clear ? 2 + Math.floor(random() * 26) : letter;
        add(heard, 0.8);
        rest(4 + Math.floor(random() * 8), 0.98);
      }
    });
  }
  return { heard: { frames: rows.length, letters: ALPHABET.length, values: Float32Array.from(rows.flat()), frame: FRAME }, starts };
}

const verse = ['the river runs along the road', 'and nobody knows its name', 'we carried a lantern home'];
const chorus = ['oh sing me the yellow song', 'until the morning comes'];
const second = ['a kettle was humming low', 'your jacket upon the chair', 'the window was full of snow'];
const full = song(verse, chorus, second);

async function check(doc: SongDoc, parts: (string | number)[], expected: string[], options?: Parameters<typeof sing>[1]) {
  const { heard, starts } = sing(parts, options);
  const found = await findLines(doc, heard);
  expect(found.map(({ line }) => line)).toEqual(expected);
  found.forEach(({ from }, i) => expect(Math.abs(from - starts[i]!)).toBeLessThan(0.5));
  return found;
}

test('the letters of a line keep their places, and digits and marks are left out', () => {
  const [first, ...others] = wordsOf('Őszi, (2x) don’t 3rd ’');
  expect(first).toEqual({ letters: [...'őszi'].map((letter) => ALPHABET.indexOf(letter)), at: [0, 1, 2, 3] });
  expect(others.map(({ letters }) => letters.map((n) => ALPHABET[n]).join(''))).toEqual(["don't"]);
});

test('letters that the model does not know count as their plain ones', () => {
  expect(wordsOf('Žań')[0]!.letters.map((n) => ALPHABET[n]).join('')).toBe('zan');
});

test('only lines with words are listened for', () => {
  const doc = song(['(2x)', 'one', ''], ['...'], ['two']);
  expect(singable(doc).map(({ id, startsSection }) => [id, startsSection])).toEqual([['0.1', true], ['2.0', true]]);
});

test('a song from top to bottom, with pauses', async () => {
  const found = await check(full, [6, ...verse, 1, ...chorus, 9, ...second, 5], ['0.0', '0.1', '0.2', '1.0', '1.1', '2.0', '2.1', '2.2']);
  expect(found.some(({ unsure }) => unsure)).toBe(false);
  for (const { from, to, letters } of found) {
    expect([letters[0]!.time, letters.at(-1)!.time]).toEqual([from, to]);
    letters.slice(1).forEach(({ at, time }, i) => {
      expect(at).toBeGreaterThan(letters[i]!.at);
      expect(time).toBeGreaterThan(letters[i]!.time);
    });
  }
});

test('a chorus that is written once is sung three times', () =>
  check(full, [2, ...verse, 1, ...chorus, 3, ...second, 1, ...chorus, 1, ...chorus, 4], ['0.0', '0.1', '0.2', '1.0', '1.1', '2.0', '2.1', '2.2', '1.0', '1.1', '1.0', '1.1']));

test('a section that is not sung is left out', () => check(full, [2, ...verse, 1, ...second, 3], ['0.0', '0.1', '0.2', '2.0', '2.1', '2.2']));

test('the last section is not sung', () => check(full, [2, ...verse, 1, ...chorus, 3], ['0.0', '0.1', '0.2', '1.0', '1.1']));

test('sounds that are not in the words are passed over', () =>
  check(full, ['~hey yeah la la na na', 2, ...verse, 1, ...chorus, 1, '~wo oh oh hey hey', 1, ...second, 2], ['0.0', '0.1', '0.2', '1.0', '1.1', '2.0', '2.1', '2.2']));

test('every fourth letter is heard wrongly', () =>
  check(full, [3, ...verse, 1, ...chorus, 2, ...second, 1, ...chorus, 2], ['0.0', '0.1', '0.2', '1.0', '1.1', '2.0', '2.1', '2.2', '1.0', '1.1'], { clear: 0.75, seed: 7 }));

test('Hungarian words', () => {
  const [first, refrain] = [['az öreg tölgyfa ága', 'őrzi a kék eget'], ['fúj a szél és hűvös', 'zúg az éji erdő']];
  return check(song(first!, refrain!), [2, ...first!, 1, ...refrain!, 1, ...first!, 1, ...refrain!, 2], ['0.0', '0.1', '1.0', '1.1', '0.0', '0.1', '1.0', '1.1']);
});

test('no words, or no sound', async () => {
  expect(await findLines(song(['(2x)']), sing([3]).heard)).toEqual([]);
  expect(await findLines(full, { frames: 0, letters: ALPHABET.length, values: new Float32Array(0), frame: FRAME })).toEqual([]);
});
