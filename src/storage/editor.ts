import { AppState } from 'react-native';

import { createOpenSong } from '@/song/open-song';

import { getStorage } from './expo-database';

/** The song open in the editor. There is one, so its undo history outlives the editor page. */
export const openSong = createOpenSong((song) => getStorage().then(({ songs }) => songs.save(song)));

// Android may close an app in the background at any time.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') void openSong.flush();
});
