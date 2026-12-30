import { AppState } from 'react-native';

import type { Instrument, Notation } from '@/settings/prefs';
import { createOpenSong } from '@/song/open-song';

import { getStorage } from './expo-database';

/** The song open in the editor. There is one, so its undo history outlives the editor page. */
export const openSong = createOpenSong((song) => getStorage().then(({ songs }) => songs.save(song)));

/** Turns the song page to the side where something new is shown, and shows piano notes as they were chosen there. */
export async function showInstrument(songId: string, instrument: Instrument, notation?: Notation): Promise<void> {
  const { prefs } = await getStorage();
  const view = await prefs.loadSongView(songId);
  if (view.instrument !== instrument || notation) await prefs.saveSongView(songId, { ...view, instrument, ...(notation && { notation }) });
}

// Android may close an app in the background at any time.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') void openSong.flush();
});
