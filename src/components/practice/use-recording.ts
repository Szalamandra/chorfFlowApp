import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import { createPlayer } from '@/listen/player';
import { createCompanion } from '@/practice/recording';

import type { Flow, TextLink } from './text-link';

type Options = {
  /** The recording, or null while there is none to play. */
  sound: string | null;
  /** The text moves, or is about to. */
  running: boolean;
  /** How much longer the song takes than in the recording. */
  pace: number;
  /** Has to stay the same. */
  onProblem: () => void;
};

/** Plays the recording of a song with its text. See "Recordings: keeping and playing them" in PLAN.md. */
export function useRecording({ sound, running, pace, onProblem }: Options): TextLink {
  const lead = useSharedValue(0);
  const behind = useSharedValue(0);
  const [companion] = useState(() => createCompanion(createPlayer, (seconds) => behind.set(seconds)));

  useEffect(() => {
    if (!sound) return;
    let current = true;
    void companion.open(sound).then((isOpen) => {
      if (current && !isOpen) onProblem();
    });
    return () => {
      current = false;
      companion.close();
    };
  }, [companion, sound, onProblem]);
  // The app in the background draws nothing, so the text couldn't tell that it stopped.
  useEffect(() => companion.setWanted(running), [companion, running]);

  const onFlow = useCallback(
    ({ kind, time, at }: Flow) => {
      if (kind === 'stop') return companion.stop();
      companion.setPace(pace);
      companion[kind]({ time, at });
    },
    [companion, pace],
  );
  const on = sound !== null;
  return useMemo(() => ({ on, lead, every: 0.1, behind, onTimeline: companion.setTimeline, onFlow }), [on, lead, behind, companion, onFlow]);
}
