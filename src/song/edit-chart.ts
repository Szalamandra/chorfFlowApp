// Every change to a chord chart. See "Chord charts" in PLAN.md. As in edit.ts, each function gives back a new
// song, or the same one if nothing can be changed.
import { produce } from 'immer';

import { chartPlaces } from '@/music/chart-places';

import { addBlock, emptyChartBars, type NewId } from './edit-bars';
import type { ChartBlock, Chord, SongDoc, TimeSignature } from './schema';

export type ChartChord = ChartBlock['measures'][number]['chords'][number];
/** A time in a bar. */
export type ChartPlace = { barId: string; tick: number };

export const newChart = (timeSignature: TimeSignature, newId: NewId): ChartBlock => ({ type: 'chart', id: newId(), timeSignature, measures: emptyChartBars(newId) });

export function findChart(song: SongDoc, id: string | null): ChartBlock | undefined {
  for (const { blocks } of song.sections) for (const block of blocks) if (block.id === id && block.type === 'chart') return block;
  return undefined;
}

export const addChart = (song: SongDoc, chosenId: string | null, newId: NewId) => addBlock(song, chosenId, newChart(song.meta.timeSignature, newId), newId);

/** The chord that starts at this place. */
export function chartChordAt({ measures }: Pick<ChartBlock, 'measures'>, { barId, tick }: ChartPlace): ChartChord | undefined {
  return measures.find(({ id }) => id === barId)?.chords.find((mark) => mark.tick === tick);
}

/** Puts a chord at a place, or replaces the one that starts there. */
export function putChartChord(song: SongDoc, chartId: string, { barId, tick }: ChartPlace, chord: Chord, newId: NewId): SongDoc {
  return produce(song, (draft) => {
    const chart = findChart(draft, chartId);
    const bar = chart?.measures.find(({ id }) => id === barId);
    if (!chart || !bar || !chartPlaces(chart.timeSignature).includes(tick)) return;
    const there = bar.chords.find((mark) => mark.tick === tick);
    if (!there) {
      bar.chords.push({ id: newId(), tick, chord });
      bar.chords.sort((a, b) => a.tick - b.tick);
    } else if (JSON.stringify(there.chord) !== JSON.stringify(chord)) there.chord = chord;
  });
}

export function deleteChartChord(song: SongDoc, chartId: string, { barId, tick }: ChartPlace): SongDoc {
  return produce(song, (draft) => {
    const bar = findChart(draft, chartId)?.measures.find(({ id }) => id === barId);
    const i = bar?.chords.findIndex((mark) => mark.tick === tick) ?? -1;
    if (i >= 0) bar?.chords.splice(i, 1);
  });
}
