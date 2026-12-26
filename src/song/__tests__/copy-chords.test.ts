import { formatChord } from '@/music/chord';
import { copyChords } from '@/song/copy-chords';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import { songSchema, type SongDoc } from '@/song/schema';

let counter = 0;
const newId = () => `new-${++counter}`;

/** Copies from a section with the `from` lines (s1-l1…) to one with the `to` lines (t-l1…). */
function run(from: string[], to: string[]) {
  const section = (id: string, prefix: string, lines: string[]) => ({
    id,
    label: id,
    blocks: lines.map((markup, i) => lineFromMarkup(`${prefix}${i + 1}`, markup)),
  });
  const song: SongDoc = { ...lyricsSample, sections: [section('s', 's-l', from), section('t', 't-l', to)] };
  const before = JSON.stringify(song);
  const result = copyChords(song, 's', 't', newId);
  expect(JSON.stringify(song)).toBe(before);
  expect(songSchema.safeParse(result.song).error).toBeUndefined();
  expect(result.song.sections[0]).toEqual(song.sections[0]);
  const target = (result.song.sections[1]?.blocks ?? []).map((b) =>
    b.type === 'lyric' ? b.chords.map((c) => `${formatChord(c.chord)}@${c.at}`).join(' ') : b.type,
  );
  return { target, check: result.check };
}

describe('Copying chords to another section', () => {
  test.each([
    // Hűs(0) er(4) dő(6) vár(9) rám(13) -> Ő(0) né(2) ha(4) fáj(7) ma(11)
    ['same syllable count: same syllable', '[C]Hűs er[G]dő vár [Am]rám', 'Ő néha fáj ma', 'C@0 G@4 Am@11'],
    // In "dió kő" every vowel is a syllable: di(0) ó kő(4)
    ['Hungarian: every vowel is a syllable', 'Ő vár [G]rám', 'dió kő', 'G@4'],
    ['English: silent e and vowel groups', '[C]red [G]lamp', 'home rain', 'C@0 G@5'],
    ['a syllable starts at the consonant before its vowel', '[C]red [G]lamp', 'window', 'C@0 G@3'],
    ['first syllable of a word: start of the word', '[C]red [G]lamp', 'no street', 'C@0 G@3'],
    ['a chord after the last letter stays there', 'red lamp[D]', 'no street', 'D@9'],
    ['letters typed with a separate accent', 'Hu\u030Bs er[G]do\u030B', 'Ma\u0301r ne\u0301ma', 'G@6'],
  ])('%s', (_, from, to, chords) => {
    expect(run([from], [to])).toEqual({ target: [chords], check: [] });
  });

  test('different syllable count: nearest word start to the same point, and marked', () => {
    // G is halfway (4 of 8). Halfway of 15 is 7.5, nearest word start 8.
    expect(run(['[C]red [G]lamp'], ['cat dog pig hen'])).toEqual({ target: ['C@0 G@8'], check: ['t-l1'] });
  });

  test('only lines with words take part, in order; leftovers get nothing', () => {
    const result = run(['[E]', '[C]red', '', '[D]lamp'], ['', 'sun', '[F][G]', 'sky', 'box']);
    expect(result).toEqual({ target: ['', 'C@0', 'F@0 G@0', 'D@0', ''], check: [] });
  });

  test('a line that already has chords is never changed, and still counts in the order', () => {
    expect(run(['[C]red', '[D]lamp'], ['s[A]un', 'sky'])).toEqual({ target: ['A@1', 'D@0'], check: [] });
  });
});
