import { randomUUID } from 'expo-crypto';
import type { Href } from 'expo-router';

import { addBar, clearBar, copyBar, deleteBar, type BarBlock } from '@/song/edit-bars';
import { openSong } from '@/storage/editor';

import type { BarAction } from './bar-strip';

/** Makes new IDs, starting with one that is already known. */
export function idsFrom(first: string): () => string {
  let known: string | null = first;
  return () => {
    const id = known ?? randomUUID();
    known = null;
    return id;
  };
}

/** The page that edits a tab, piano notes or a chart. */
export function blockPage(songId: string, type: BarBlock['type'], blockId: string): Href {
  if (type === 'tab') return { pathname: '/tab/[id]', params: { id: songId, tab: blockId } };
  if (type === 'piano') return { pathname: '/piano/[id]', params: { id: songId, piano: blockId } };
  return { pathname: '/chart/[id]', params: { id: songId, chart: blockId } };
}

/** Adds an empty bar at the end, and gives its ID. */
export function addLastBar(blockId: string): string {
  const barId = randomUUID();
  openSong.change((song) => addBar(song, blockId, null, idsFrom(barId)));
  return barId;
}

/** Runs an action of the bar menu, and gives the ID of the bar to go to. */
export function changeBar({ id: blockId, measures }: BarBlock, barId: string, action: BarAction): string {
  if (action === 'clear') {
    openSong.change((song) => clearBar(song, blockId, barId));
    return barId;
  }
  if (action === 'delete') {
    const index = measures.findIndex(({ id }) => id === barId);
    openSong.change((song) => deleteBar(song, blockId, barId));
    return (measures[index + 1] ?? measures[index - 1])?.id ?? barId;
  }
  const newBar = randomUUID();
  openSong.change((song) => (action === 'copy' ? copyBar : addBar)(song, blockId, barId, idsFrom(newBar)));
  return newBar;
}
