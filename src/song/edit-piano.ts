// Every change to piano notes. See "Piano notes: entering notes" in PLAN.md. As in edit.ts, each function gives
// back a new song, or the same one if nothing can be changed.
import { produce } from 'immer';

import { stepDuration, stepStarts, type StepSize } from '@/music/steps';

import { addBlock, emptyBars, endBefore, roomAt, type NewId } from './edit-bars';
import { ticksPerMeasure, type PianoBlock, type SongDoc, type TimeSignature } from './schema';

type PianoNote = PianoBlock['measures'][number]['notes'][number];
export type Hand = PianoNote['hand'];
type Time = { barId: string; tick: number };
/** A time in a bar, for one hand. */
export type PianoPlace = Time & { hand: Hand };

export function newPiano(timeSignature: TimeSignature, newId: NewId): PianoBlock {
  return { type: 'piano', id: newId(), timeSignature, measures: emptyBars(newId) };
}

export function findPiano(song: SongDoc, id: string | null): PianoBlock | undefined {
  for (const { blocks } of song.sections) for (const block of blocks) if (block.id === id && block.type === 'piano') return block;
  return undefined;
}

export const addPiano = (song: SongDoc, chosenId: string | null, newId: NewId) => addBlock(song, chosenId, newPiano(song.meta.timeSignature, newId), newId);

function changePiano(song: SongDoc, pianoId: string, change: (piano: PianoBlock) => void): SongDoc {
  return produce(song, (draft) => {
    const piano = findPiano(draft, pianoId);
    if (piano) change(piano);
  });
}

/** The notes that start at this time, for both hands. */
export const notesAt = ({ measures }: PianoBlock, { barId, tick }: Time): PianoNote[] =>
  measures.find(({ id }) => id === barId)?.notes.filter((note) => note.tick === tick) ?? [];

/** Adds a note, takes it away if this hand already plays it, or takes it over from the other hand. */
export function tapKey(song: SongDoc, pianoId: string, { barId, tick, hand }: PianoPlace, midi: number, length: number, newId: NewId): SongDoc {
  return changePiano(song, pianoId, (piano) => {
    const bar = piano.measures.find(({ id }) => id === barId);
    if (!bar || tick < 0 || tick >= ticksPerMeasure(piano.timeSignature) || midi < 0 || midi > 127) return;
    const onKey = bar.notes.filter((note) => note.midi === midi);
    const there = onKey.filter((note) => note.tick === tick);
    const own = there.find((note) => note.hand === hand);
    if (own) {
      bar.notes.splice(bar.notes.indexOf(own), 1);
      return;
    }
    if (there[0]) {
      there[0].hand = hand;
      return;
    }
    endBefore(onKey, tick);
    bar.notes.push({ id: newId(), tick, durationTicks: Math.min(length, roomAt(piano.timeSignature, onKey, tick)), midi, hand });
    bar.notes.sort((a, b) => a.tick - b.tick || a.midi - b.midi);
  });
}

/** Makes notes one step longer or shorter, each as far as it has room. */
export function stepNotes(song: SongDoc, pianoId: string, noteIds: readonly string[], step: StepSize, direction: -1 | 1): SongDoc {
  return changePiano(song, pianoId, ({ timeSignature, measures }) => {
    for (const { notes } of measures)
      for (const note of notes) {
        if (!noteIds.includes(note.id)) continue;
        const room = roomAt(timeSignature, notes.filter(({ midi }) => midi === note.midi), note.tick);
        note.durationTicks = Math.min(room, stepDuration(note.durationTicks, step, direction));
      }
  });
}

export function deleteNotes(song: SongDoc, pianoId: string, noteIds: readonly string[]): SongDoc {
  return changePiano(song, pianoId, ({ measures }) => {
    for (const bar of measures) if (bar.notes.some(({ id }) => noteIds.includes(id))) bar.notes = bar.notes.filter(({ id }) => !noteIds.includes(id));
  });
}

/** Where "Next" goes: on by this length, or to the start of the next bar. Null at the end of the last bar. */
export function nextTime({ measures, timeSignature }: PianoBlock, { barId, tick }: Time, length: number): Time | null {
  if (tick + length < ticksPerMeasure(timeSignature)) return { barId, tick: tick + length };
  const next = measures[measures.findIndex(({ id }) => id === barId) + 1];
  return next && next.id !== barId ? { barId: next.id, tick: 0 } : null;
}

/** Where "Back" goes: to the nearest earlier note of this hand or step. Null at the start of the first bar. */
export function timeBefore({ measures, timeSignature }: PianoBlock, { barId, tick, hand }: PianoPlace, step: StepSize): Time | null {
  const i = measures.findIndex(({ id }) => id === barId);
  const [bar, end] = tick > 0 ? [measures[i], tick] : [measures[i - 1], Infinity];
  if (!bar) return null;
  const starts = [...stepStarts(ticksPerMeasure(timeSignature), step), ...bar.notes.filter((note) => note.hand === hand).map((note) => note.tick)];
  return { barId: bar.id, tick: Math.max(...starts.filter((start) => start < end)) };
}
