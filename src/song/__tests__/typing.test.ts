import { splitLetters } from '@/music/graphemes';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import type { LyricLine, SongDoc } from '@/song/schema';
import { describeSection, sectionNames } from '@/song/section-names';
import { joinToAbove, typeInLine } from '@/song/typing';

const songOf = (...lines: string[]): SongDoc => ({
  ...lyricsSample,
  sections: [{ id: 's', label: '', blocks: lines.map((line, i) => lineFromMarkup(`l${i}`, line)) }],
});
const ids = () => {
  let n = 0;
  return () => `new${++n}`;
};
/** The lines as text, with each chord written before its letter. */
const written = (song: SongDoc) =>
  song.sections.flatMap((s) => s.blocks).map((block) => {
    const { text, chords } = block as LyricLine;
    const letters = splitLetters(text);
    return Array.from({ length: letters.length + 1 }, (_, i) => chords.filter((c) => c.at === i).map((c) => ('root' in c.chord ? `[${c.chord.root}]` : '')).join('') + (letters[i] ?? '')).join('');
  });

test('Enter in the middle of a line moves the words and chords after it down', () => {
  const { song, next } = typeInLine(songOf('[A]Őszi fény a [B]házon'), 'l0', 'Őszi fény \na házon', 10, ids());
  expect(written(song)).toEqual(['[A]Őszi fény', 'a [B]házon']);
  expect(next).toEqual({ id: 'new1', cursor: 0 });
});

test('Enter at the end starts an empty line, and at the start it pushes the line down', () => {
  expect(written(typeInLine(songOf('[A]Hó[B]'), 'l0', 'Hó\n', 2, ids()).song)).toEqual(['[A]Hó[B]', '']);
  expect(written(typeInLine(songOf('[A]Hó[B]'), 'l0', '\nHó', 0, ids()).song)).toEqual(['', '[A]Hó[B]']);
});

test('pasting several lines keeps their order, and typing goes on after the last one', () => {
  const { song, next } = typeInLine(songOf('[A]start [B]end', 'below'), 'l0', 'start one\r\ntwo\nthree end', 6, ids());
  expect(written(song)).toEqual(['[A]start one', 'two', 'three [B]end', 'below']);
  const last = song.sections[0]?.blocks[2] as LyricLine;
  expect(next).toEqual({ id: last.id, cursor: 'three '.length });
});

test('plain typing changes only the line', () => {
  const { song, next } = typeInLine(songOf('ab [C]cd'), 'l0', 'abX cd', 2, ids());
  expect(written(song)).toEqual(['abX [C]cd']);
  expect(next).toBeNull();
});

test('Backspace at the start joins, with the cursor at the seam', () => {
  const { song, next } = joinToAbove(songOf('[A]one', '[B]two'), 'l1');
  expect(written(song)).toEqual(['[A]one [B]two']);
  expect(next).toEqual({ id: 'l0', cursor: 4 });
  const first = songOf('one');
  expect(joinToAbove(first, 'l0')).toEqual({ song: first, next: null });
});

test('suggested section names count the verses above, in the language of the song', () => {
  const sections = (...labels: string[]) => labels.map((label, i) => ({ id: `s${i}`, label, blocks: [lineFromMarkup(`x${i}`, 'words here')] }));
  const english: SongDoc = { ...lyricsSample, sections: sections('Verse 1', 'My part', '') };
  expect(sectionNames(english, 's2').slice(0, 2)).toEqual(['Verse 2', 'Chorus']);
  expect(sectionNames(english, 's2')).toContain('My part');
  const hungarian: SongDoc = { ...lyricsSample, sections: [{ id: 'h', label: '', blocks: [lineFromMarkup('x', 'Őszi fény a házfalon')] }] };
  expect(sectionNames(hungarian, 'h').slice(0, 2)).toEqual(['1. versszak', 'Refrén']);
  expect(english.sections.map(describeSection)).toEqual(['Verse 1', 'My part', '“words here”']);
});
