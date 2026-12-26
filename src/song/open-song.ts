// The song that is open in the editor, its history, and saving. See "Open song" in PLAN.md.
import { createStore } from 'zustand/vanilla';

import { change, redo, startHistory, undo, type History } from './history';
import type { SongDoc } from './schema';

const PAUSE = 500;
const LONGEST_WAIT = 2000;

export type OpenSongState = { history: History<SongDoc> | null; problem: string | null };

export function createOpenSong(save: (song: SongDoc) => Promise<unknown>) {
  const store = createStore<OpenSongState>(() => ({ history: null, problem: null }));
  let saved: SongDoc | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** When the oldest change that isn't saved yet has to be saved. */
  let deadline: number | null = null;
  let saving: Promise<void> = Promise.resolve();

  const flush = (): Promise<void> => {
    clearTimeout(timer);
    deadline = null;
    const song = store.getState().history?.present;
    if (song && song !== saved) {
      const before = saved;
      // Set at once, so that the same version is never saved twice.
      saved = song;
      saving = attempt(song, before);
    }
    return saving;
  };

  const attempt = async (song: SongDoc, before: SongDoc | null) => {
    try {
      await save(song);
      store.setState({ problem: null });
    } catch (error) {
      if (saved === song) saved = before;
      store.setState({ problem: `Not saved: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  const update = (step: (history: History<SongDoc>) => History<SongDoc>) => {
    const { history } = store.getState();
    const next = history && step(history);
    if (!next || next === history) return;
    store.setState({ history: next });
    if (next.present === history.present) return;
    deadline ??= Date.now() + LONGEST_WAIT;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), Math.max(0, Math.min(PAUSE, deadline - Date.now())));
  };

  return {
    store,
    /** Opens a song as it was loaded. Its history stays if nothing else has changed it since. */
    open(song: SongDoc) {
      const present = store.getState().history?.present;
      if (present && JSON.stringify(present) === JSON.stringify(song)) return;
      void flush();
      saved = song;
      store.setState({ history: startHistory(song), problem: null });
    },
    /** Changes the open song. Changes in a row with the same group count as one step to undo. */
    change: (edit: (song: SongDoc) => SongDoc, group?: string) => update((history) => change(history, edit(history.present), group)),
    undo: () => update(undo),
    redo: () => update(redo),
    /** Saves at once what isn't saved yet. A failure is kept in `problem`. */
    flush,
  };
}
