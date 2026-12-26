// What typing does to a song. See "Splitting and joining lines" in PLAN.md.
import { cursorAfterEdit } from '@/music/edit-line';
import { countLetters } from '@/music/graphemes';

import { changeLineText, findLine, lineAbove, joinLine, splitLine } from './edit';
import type { SongDoc } from './schema';

/** Where typing goes on: a line or a section, and the cursor in UTF-16 units. */
export type Typing = { id: string; cursor: number };

/** Changes a line to what was typed or pasted. Every line break starts a new line. */
export function typeInLine(song: SongDoc, lineId: string, typed: string, selectionEnd: number, newId: () => string): { song: SongDoc; next: Typing | null } {
  const line = findLine(song, lineId);
  if (!line) return { song, next: null };
  const parts = typed.split(/\r\n|\r|\n/);
  const text = parts.join('');
  let changed = changeLineText(song, lineId, text, cursorAfterEdit(line.text, text, selectionEnd));
  if (parts.length === 1) return { song: changed, next: null };

  let lowest: string | null = null;
  // From the last break to the first, so the places of the earlier ones stay right.
  for (let i = parts.length - 1; i > 0; i--) {
    changed = splitLine(changed, lineId, countLetters(parts.slice(0, i).join('').normalize('NFC')), () => {
      const id = newId();
      lowest ??= id;
      return id;
    });
  }
  const after = line.text.length - selectionEnd;
  return { song: changed, next: lowest && { id: lowest, cursor: Math.max(0, (findLine(changed, lowest)?.text.length ?? 0) - after) } };
}

/** Joins a line to the one above, with the cursor where the two meet. */
export function joinToAbove(song: SongDoc, lineId: string): { song: SongDoc; next: Typing | null } {
  const above = lineAbove(song, lineId);
  const lower = findLine(song, lineId);
  if (!above || !lower) return { song, next: null };
  const joined = joinLine(song, lineId);
  return { song: joined, next: { id: above.id, cursor: (findLine(joined, above.id)?.text.length ?? 0) - lower.text.length } };
}
