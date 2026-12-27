import { lineFromMarkup, lyricsSample } from '@/song/samples';

import { formatChord } from '../chord';
import { countLetters } from '../graphemes';
import { layoutLine } from '../layout';

const layout = (markup: string) => {
  const line = lineFromMarkup('x', markup);
  const chords = line.chords.map((c) => ({ at: c.at, name: formatChord(c.chord) }));
  return { line, chords, words: layoutLine(line.text, chords) };
};

const sampleLines = lyricsSample.sections.flatMap((s) => s.blocks).flatMap((b) => (b.type === 'lyric' ? [b] : []));

test.each(sampleLines.map((line) => [line.text || 'chords only', line] as const))('keeps every letter and chord: %s', (_text, line) => {
  const chords = line.chords.map((c) => ({ at: c.at, name: formatChord(c.chord) }));
  let at = 0;
  const found = layoutLine(line.text, chords)
    .flat()
    .flatMap((s) => {
      const here = at;
      at += countLetters(s.text);
      return s.chord === null ? [] : [{ at: here, name: s.chord }];
    });
  expect(found).toEqual(chords);
  expect(layoutLine(line.text, chords).flat().map((s) => s.text).join('')).toBe(line.text);
});

test('a tight word joins its parts, so "melody" reads as one word', () => {
  const { words } = layout('the [F#m7b5]mel[B7]o[Em]dy we');
  expect(words.map((w) => w.map((s) => [s.text, s.joins]))).toEqual([
    [['the ', false]],
    [['mel', true], ['o', true], ['dy ', false]],
    [['we', false]],
  ]);
});

test('a wide chord hangs over the next word when there is room, and not when another chord is near', () => {
  expect(layout('mor[Cmaj7]ning keeps the').words[0]?.[1]).toMatchObject({ chord: 'Cmaj7', overhang: true });
  expect(layout('mor[Cmaj7]n [G]keeps').words[0]?.[1]).toMatchObject({ chord: 'Cmaj7', overhang: false });
});

test('chords after the last letter can wrap on their own and never add a hyphen', () => {
  const { words } = layout('elcsendes[F]ül[G][C]');
  expect(words.map((w) => w.map((s) => s.chord))).toEqual([[null, 'F'], ['G'], ['C']]);
  expect(words[0]?.[1]?.joins).toBe(false);
});

test('two chords on one letter inside a word keep the word together', () => {
  const { words } = layout('mel[B7][Em]ody');
  expect(words).toHaveLength(1);
  expect(words[0]?.map((s) => s.joins)).toEqual([true, true, false]);
});
