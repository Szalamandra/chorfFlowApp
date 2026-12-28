import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { messageOf } from '@/problem';
import type { SongViewPrefs } from '@/settings/prefs';
import type { SongDoc } from '@/song/schema';

import { openSong } from './editor';
import { getStorage } from './expo-database';

export type LoadedSong =
  | { status: 'loading' }
  | { status: 'ok'; song: SongDoc; view: SongViewPrefs }
  /** `retry` is there when trying again can help. */
  | { status: 'problem'; problem: string; retry?: () => void };

async function load(id: string): Promise<LoadedSong> {
  // The editor may still be saving its last change.
  await openSong.flush();
  const { songs, prefs } = await getStorage();
  const stored = await songs.load(id);
  if (stored.status === 'ok') return { status: 'ok', song: stored.song, view: await prefs.loadSongView(id) };
  const problems = {
    missing: 'This song is no longer in the library.',
    newer: 'This song was saved by a newer version of ChordFlow. Update the app to open it. The song is still stored.',
    invalid: `This song can't be read. It is still stored, unchanged. Details: ${'problem' in stored ? stored.problem : ''}`,
  };
  return { status: 'problem', problem: problems[stored.status] };
}

/** Loads a song, and loads it again whenever its screen comes back to the front. */
export function useSong(id: string): [LoadedSong, (next: LoadedSong) => void] {
  const [state, setState] = useState<LoadedSong>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      load(id)
        .catch((error: unknown): LoadedSong => ({
          status: 'problem',
          problem: `This song could not be opened. Details: ${messageOf(error)}`,
          retry: () => {
            setState({ status: 'loading' });
            setAttempt(attempt + 1);
          },
        }))
        .then((next) => {
          if (current) setState(next);
        });
      return () => {
        current = false;
      };
    }, [id, attempt]),
  );
  return [state, setState];
}
