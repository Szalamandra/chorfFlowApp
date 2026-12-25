import { splitLetters } from './graphemes';

type Line = { text: string; chords: { at: number }[] };

/**
 * Changes the words of a line and keeps every chord on its letter.
 *
 * `cursor` is where the cursor is after the edit, counted in letters. It settles cases the text
 * alone can't: after typing another "a" into "aa", only the cursor shows which one is new.
 */
export function editLineText<L extends Line>(line: L, newText: string, cursor?: number): L {
  const text = newText.normalize('NFC');
  const before = splitLetters(line.text);
  const after = splitLetters(text);
  const shorter = Math.min(before.length, after.length);

  let sameStart = 0;
  while (sameStart < shorter && before[sameStart] === after[sameStart]) sameStart++;
  let sameEnd = 0;
  while (sameEnd < shorter && before[before.length - 1 - sameEnd] === after[after.length - 1 - sameEnd]) sameEnd++;

  // The edit replaced before[start..end) and moved everything after it by `shift`.
  let start = sameStart;
  let kept = Math.min(sameEnd, shorter - start);
  if (cursor !== undefined && sameStart + sameEnd > shorter) {
    // Letters were only added or only removed, next to identical ones, so there are several possible
    // places. The cursor picks one of them. A wrong cursor can't point anywhere else.
    const added = Math.max(0, after.length - before.length);
    start = Math.max(shorter - sameEnd, Math.min(cursor - added, sameStart));
    kept = shorter - start;
  }
  const end = before.length - kept;
  const shift = after.length - before.length;

  const move = (at: number) => {
    if (at < start) return at;
    if (at < end) return start;
    // Text added at the very end goes under the chords that were waiting there.
    if (start === before.length) return at;
    return at + shift;
  };

  return { ...line, text, chords: line.chords.map((mark) => ({ ...mark, at: move(mark.at) })) };
}

/** Works out the `cursor` for editLineText from where the selection ended before the edit. */
export function cursorAfterEdit(oldText: string, newText: string, selectionEnd: number): number {
  const lettersAfterSelection = splitLetters(oldText.slice(selectionEnd)).length;
  return Math.max(0, splitLetters(newText).length - lettersAfterSelection);
}
