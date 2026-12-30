// What guitar tabs, piano notes and chord charts have in common: bars, and room for a note. See "Guitar tabs: bars and
// tunings" and "Piano notes" in PLAN.md. As in edit.ts, each function gives back a new song, or the same one if
// nothing can be changed.
import { produce } from 'immer';

import { dropLooseHolds } from './held-notes';
import { ticksPerMeasure, type Block, type ChartBlock, type PianoBlock, type SongDoc, type TabBlock, type TimeSignature } from './schema';

export type NewId = () => string;
export type BarBlock = TabBlock | PianoBlock | ChartBlock;
type Timed = { id: string; tick: number; durationTicks: number };
type Bar = { id: string; notes: { id: string }[] } | { id: string; chords: { id: string }[] };
/** The part that all of these blocks have. */
type Bars = { type: BarBlock['type']; measures: Bar[] };

const NEW_BARS = 4;

export const emptyNotes = (newId: NewId) => ({ id: newId(), notes: [] });
const emptyChords = (newId: NewId) => ({ id: newId(), chords: [] });
const emptyBar = ({ type }: Bars, newId: NewId): Bar => (type === 'chart' ? emptyChords : emptyNotes)(newId);
export const emptyBars = (newId: NewId) => Array.from({ length: NEW_BARS }, () => emptyNotes(newId));
export const emptyChartBars = (newId: NewId) => Array.from({ length: NEW_BARS }, () => emptyChords(newId));

/** The same bar with new IDs. */
export function freshBar<T extends Bar>(bar: T, newId: NewId): T {
  const fresh = (items: { id: string }[]) => items.map((item) => ({ ...item, id: newId() }));
  return { ...bar, id: newId(), ...('chords' in bar ? { chords: fresh(bar.chords) } : { notes: fresh(bar.notes) }) };
}

const hasBars = (block: Block): block is BarBlock => block.type !== 'lyric';

export function findBars(song: SongDoc, id: string | null): BarBlock | undefined {
  for (const { blocks } of song.sections) for (const block of blocks) if (block.id === id && hasBars(block)) return block;
  return undefined;
}

/** Puts a new block below the chosen line, at the end of the chosen section, or into a new section at the end. */
export function addBlock(song: SongDoc, chosenId: string | null, block: BarBlock, newId: NewId): SongDoc {
  return produce(song, (draft) => {
    const section = draft.sections.find(({ id, blocks }) => id === chosenId || blocks.some((other) => other.id === chosenId));
    if (!section) {
      draft.sections.push({ id: newId(), label: '', blocks: [block] });
      return;
    }
    const above = section.blocks.findIndex(({ id }) => id === chosenId);
    section.blocks.splice(above < 0 ? section.blocks.length : above + 1, 0, block);
  });
}

function changeBars(song: SongDoc, blockId: string, change: (block: Bars) => void): SongDoc {
  return produce(song, (draft) => {
    const block = findBars(draft, blockId);
    if (!block) return;
    change(block);
    if (block.type === 'piano') dropLooseHolds(block);
  });
}

/** Puts an empty bar after another one, or at the end. */
export function addBar(song: SongDoc, blockId: string, afterId: string | null, newId: NewId): SongDoc {
  return changeBars(song, blockId, (block) => {
    const { measures } = block;
    const after = measures.findIndex(({ id }) => id === afterId);
    if (afterId === null) measures.push(emptyBar(block, newId));
    else if (after >= 0) measures.splice(after + 1, 0, emptyBar(block, newId));
  });
}

/** Puts a copy of a bar directly after it. */
export function copyBar(song: SongDoc, blockId: string, barId: string, newId: NewId): SongDoc {
  return changeBars(song, blockId, ({ measures }) => {
    const i = measures.findIndex(({ id }) => id === barId);
    const bar = measures[i];
    if (bar) measures.splice(i + 1, 0, freshBar(bar, newId));
  });
}

export function clearBar(song: SongDoc, blockId: string, barId: string): SongDoc {
  return changeBars(song, blockId, ({ measures }) => {
    const bar = measures.find(({ id }) => id === barId);
    if (!bar) return;
    if ('chords' in bar) {
      if (bar.chords.length > 0) bar.chords = [];
    } else if (bar.notes.length > 0) bar.notes = [];
  });
}

/** Deletes a bar, unless it is the last one that is left. */
export function deleteBar(song: SongDoc, blockId: string, barId: string): SongDoc {
  return changeBars(song, blockId, ({ measures }) => {
    const i = measures.findIndex(({ id }) => id === barId);
    if (i >= 0 && measures.length > 1) measures.splice(i, 1);
  });
}

/** How long a note at `tick` can be. `beside` has the notes that it may not touch, on its string or key. */
export function roomAt(timeSignature: TimeSignature, beside: readonly Timed[], tick: number): number {
  return Math.min(ticksPerMeasure(timeSignature), ...beside.filter((note) => note.tick > tick).map((note) => note.tick)) - tick;
}

/** Shortens what still sounds at `tick`. */
export function endBefore(beside: readonly Timed[], tick: number): void {
  for (const note of beside) if (note.tick < tick) note.durationTicks = Math.min(note.durationTicks, tick - note.tick);
}
