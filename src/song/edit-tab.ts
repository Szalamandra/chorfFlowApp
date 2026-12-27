// Every change to a guitar tab. See "Guitar tabs" in PLAN.md. As in edit.ts, each function gives back a new
// song, or the same one if nothing can be changed.
import { produce } from 'immer';

import { stepDuration, type StepSize } from '@/music/steps';
import { notesBefore, type TabNote } from '@/music/tab-marks';
import { STANDARD } from '@/music/tunings';

import { ticksPerMeasure, type SongDoc, type TabBlock, type TimeSignature } from './schema';

type NewId = () => string;
type TabBar = TabBlock['measures'][number];
export type TabLink = NonNullable<TabNote['link']>;
/** A string, and a time in a bar. */
export type TabPlace = { barId: string; tick: number; string: number };

const NEW_BARS = 4;
const HIGHEST_FRET = 24;

const emptyBar = (newId: NewId): TabBar => ({ id: newId(), notes: [] });

export function newTab(timeSignature: TimeSignature, newId: NewId): TabBlock {
  const id = newId();
  return { type: 'tab', id, timeSignature, tuning: [...STANDARD], measures: Array.from({ length: NEW_BARS }, () => emptyBar(newId)) };
}

export function findTab(song: SongDoc, id: string | null): TabBlock | undefined {
  for (const { blocks } of song.sections) for (const block of blocks) if (block.id === id && block.type === 'tab') return block;
  return undefined;
}

/** Puts a new tab below the chosen line, at the end of the chosen section, or into a new section at the end. */
export function addTab(song: SongDoc, chosenId: string | null, newId: NewId): SongDoc {
  const tab = newTab(song.meta.timeSignature, newId);
  return produce(song, (draft) => {
    const section = draft.sections.find(({ id, blocks }) => id === chosenId || blocks.some((block) => block.id === chosenId));
    if (!section) {
      draft.sections.push({ id: newId(), label: '', blocks: [tab] });
      return;
    }
    const above = section.blocks.findIndex(({ id }) => id === chosenId);
    section.blocks.splice(above < 0 ? section.blocks.length : above + 1, 0, tab);
  });
}

function changeTab(song: SongDoc, tabId: string, change: (tab: TabBlock) => void): SongDoc {
  return produce(song, (draft) => {
    const tab = findTab(draft, tabId);
    if (tab) change(tab);
  });
}

/** The note that starts at this place. */
export function noteAt({ measures }: TabBlock, { barId, tick, string }: TabPlace): TabNote | undefined {
  return measures.find(({ id }) => id === barId)?.notes.find((note) => note.tick === tick && note.string === string);
}

export const findNote = (song: SongDoc, tabId: string, noteId: string): TabNote | undefined =>
  findTab(song, tabId)?.measures.flatMap(({ notes }) => notes).find(({ id }) => id === noteId);

const nextOnString = (notes: readonly TabNote[], { tick, string }: { tick: number; string: number }) =>
  Math.min(Infinity, ...notes.filter((note) => note.string === string && note.tick > tick).map((note) => note.tick));

/** Puts a note at a place, or changes the fret of the one that starts there. */
export function putNote(song: SongDoc, tabId: string, place: TabPlace, fret: number, length: number, newId: NewId): SongDoc {
  const { barId, tick, string } = place;
  return changeTab(song, tabId, (tab) => {
    const end = ticksPerMeasure(tab.timeSignature);
    const bar = tab.measures.find(({ id }) => id === barId);
    if (!bar || tick < 0 || tick >= end || string < 1 || string > tab.tuning.length || fret < 0 || fret > HIGHEST_FRET) return;
    const there = noteAt(tab, place);
    if (there) {
      there.fret = fret;
      return;
    }
    for (const note of bar.notes)
      if (note.string === string && note.tick < tick) note.durationTicks = Math.min(note.durationTicks, tick - note.tick);
    const durationTicks = Math.min(length, Math.min(end, nextOnString(bar.notes, place)) - tick);
    bar.notes.push({ id: newId(), tick, durationTicks, string, fret });
    bar.notes.sort((a, b) => a.tick - b.tick || a.string - b.string);
  });
}

function changeNote(song: SongDoc, tabId: string, noteId: string, change: (note: TabNote, bar: TabBar, tab: TabBlock) => void): SongDoc {
  return changeTab(song, tabId, (tab) => {
    for (const bar of tab.measures) {
      const note = bar.notes.find(({ id }) => id === noteId);
      if (note) change(note, bar, tab);
    }
  });
}

export function deleteNote(song: SongDoc, tabId: string, noteId: string): SongDoc {
  return changeNote(song, tabId, noteId, (_, bar) => {
    bar.notes.splice(bar.notes.findIndex(({ id }) => id === noteId), 1);
  });
}

/** Makes a note one step longer or shorter, as far as there is room. */
export function stepNote(song: SongDoc, tabId: string, noteId: string, step: StepSize, direction: -1 | 1): SongDoc {
  return changeNote(song, tabId, noteId, (note, bar, tab) => {
    const room = Math.min(ticksPerMeasure(tab.timeSignature), nextOnString(bar.notes, note)) - note.tick;
    note.durationTicks = Math.min(room, stepDuration(note.durationTicks, step, direction));
  });
}

/** Whether a note can be joined to the one before it on its string. */
export function canLink(tab: TabBlock, note: TabNote): boolean {
  const before = notesBefore(tab).get(note.id);
  return before !== undefined && before.fret !== note.fret;
}

/** Adds a mark, replaces the other one, or takes the same one away. */
export function toggleLink(song: SongDoc, tabId: string, noteId: string, link: TabLink): SongDoc {
  return changeNote(song, tabId, noteId, (note, _, tab) => {
    if (note.link === link) delete note.link;
    else if (canLink(tab, note)) note.link = link;
  });
}

/** Puts an empty bar after another one, or at the end. */
export function addBar(song: SongDoc, tabId: string, afterId: string | null, newId: NewId): SongDoc {
  return changeTab(song, tabId, ({ measures }) => {
    const after = measures.findIndex(({ id }) => id === afterId);
    if (afterId === null) measures.push(emptyBar(newId));
    else if (after >= 0) measures.splice(after + 1, 0, emptyBar(newId));
  });
}

/** Puts a copy of a bar directly after it. */
export function copyBar(song: SongDoc, tabId: string, barId: string, newId: NewId): SongDoc {
  return changeTab(song, tabId, ({ measures }) => {
    const i = measures.findIndex(({ id }) => id === barId);
    const bar = measures[i];
    if (bar) measures.splice(i + 1, 0, { id: newId(), notes: bar.notes.map((note) => ({ ...note, id: newId() })) });
  });
}

export function clearBar(song: SongDoc, tabId: string, barId: string): SongDoc {
  return changeTab(song, tabId, ({ measures }) => {
    const bar = measures.find(({ id }) => id === barId);
    if (bar && bar.notes.length > 0) bar.notes = [];
  });
}

/** Deletes a bar, unless it is the last one that is left. */
export function deleteBar(song: SongDoc, tabId: string, barId: string): SongDoc {
  return changeTab(song, tabId, ({ measures }) => {
    const i = measures.findIndex(({ id }) => id === barId);
    if (i >= 0 && measures.length > 1) measures.splice(i, 1);
  });
}

/** Changes the tuning. The fret numbers stay. */
export function setTuning(song: SongDoc, tabId: string, tuning: readonly number[]): SongDoc {
  return changeTab(song, tabId, (tab) => {
    if (tuning.length === tab.tuning.length && tuning.some((pitch, i) => pitch !== tab.tuning[i])) tab.tuning = [...tuning];
  });
}
