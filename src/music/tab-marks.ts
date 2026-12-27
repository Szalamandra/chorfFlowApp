// How the notes of a tab are joined. See "Guitar tabs: marks" in PLAN.md.
import type { TabBlock } from '@/song/schema';

export type TabNote = TabBlock['measures'][number]['notes'][number];
export type TabMark = 'h' | 'p' | '/' | '\\';

/** For each note, the one before it on the same string. */
export function notesBefore({ measures }: Pick<TabBlock, 'measures'>): Map<string, TabNote> {
  const before = new Map<string, TabNote>();
  const last = new Map<number, TabNote>();
  for (const { notes } of measures)
    for (const note of notes.toSorted((a, b) => a.tick - b.tick)) {
      const previous = last.get(note.string);
      if (previous) before.set(note.id, previous);
      last.set(note.string, note);
    }
  return before;
}

/** The marks that are shown, by the ID of the note they lead to. */
export function tabMarks(tab: Pick<TabBlock, 'measures'>): Map<string, TabMark> {
  const before = notesBefore(tab);
  const marks = new Map<string, TabMark>();
  for (const { notes } of tab.measures)
    for (const { id, fret, link } of notes) {
      const from = before.get(id)?.fret;
      if (!link || from === undefined || from === fret) continue;
      const up = fret > from;
      marks.set(id, link === 'slur' ? (up ? 'h' : 'p') : up ? '/' : '\\');
    }
  return marks;
}
