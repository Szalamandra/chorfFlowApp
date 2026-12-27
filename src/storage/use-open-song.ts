import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { useStore } from 'zustand';

import type { SongDoc } from '@/song/schema';

import { openSong } from './editor';
import { useSong, type LoadedSong } from './use-song';

/** Opens a song for editing. Every editor page uses the same open song, so undo and saving cover them all. */
export function useOpenSong(id: string): { state: LoadedSong; song: SongDoc | null } {
  const [state] = useSong(id);
  const song = useStore(openSong.store, ({ history }) => history?.present);
  const loaded = state.status === 'ok' ? state.song : null;
  useEffect(() => {
    if (loaded) openSong.open(loaded);
  }, [loaded]);
  useFocusEffect(useCallback(() => () => void openSong.flush(), []));
  return { state, song: state.status === 'ok' && song?.id === id ? song : null };
}
