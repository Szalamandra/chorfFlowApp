import { lineFromMarkup } from '@/song/samples';

import { cursorAfterEdit, editLineText } from '../edit-line';
import { splitLetters } from '../graphemes';

/** Types text one letter at a time, the way a person does. */
function type(markup: string, position: number, text: string, cursorFor: (old: string, next: string, at: number) => number | undefined) {
  let line = lineFromMarkup('x', markup);
  let at = position;
  for (const letter of text) {
    const next = line.text.slice(0, at) + letter + line.text.slice(at);
    line = editLineText(line, next, cursorFor(line.text, next, at));
    at += letter.length;
  }
  return line;
}

const chordLetters = (line: ReturnType<typeof type>) => line.chords.map((c) => splitLetters(line.text)[c.at] ?? 'end');

// Found in the browser preview: an outdated cursor position pulled the F chord onto the typed word.
test.each([
  ['the right cursor', (old: string, next: string, at: number) => cursorAfterEdit(old, next, at)],
  ['no cursor', () => undefined],
  ['a cursor stuck at the start', () => 0],
  ['a cursor stuck at the end', (_old: string, next: string) => next.length],
  ['an impossible cursor', () => 999],
])('typing a word keeps the later chords on their letters with %s', (_name, cursorFor) => {
  const line = type('Halkan elcsendes[F]ül[G][C]', 7, 'nagyon ', cursorFor);
  expect(line.text).toBe('Halkan nagyon elcsendesül');
  expect(chordLetters(line)).toEqual(['ü', 'end', 'end']);
});

test('the cursor decides which of several identical letters is new', () => {
  const line = { text: 'aa', chords: [{ at: 1 }] };
  expect(editLineText(line, 'aaa', 1).chords).toEqual([{ at: 2 }]);
  expect(editLineText(line, 'aaa', 3).chords).toEqual([{ at: 1 }]);
});

test('cursorAfterEdit covers typing, deleting and replacing a selection', () => {
  expect(cursorAfterEdit('abcd', 'abXcd', 2)).toBe(3);
  expect(cursorAfterEdit('abcd', 'acd', 2)).toBe(1);
  expect(cursorAfterEdit('abcd', 'aXYd', 3)).toBe(3);
});
