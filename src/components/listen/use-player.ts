import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { createPlayer } from '@/listen/player';

/** How often the page looks where the recording is. */
const LOOK_MS = 80;

/** Plays a recording as long as the page is open. It stops when the app goes to the background. */
export function usePlayer(sound: string, onProblem: () => void) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const problem = useRef(onProblem);
  const player = useMemo(
    () =>
      createPlayer(() => {
        setPlaying(false);
      }),
    [],
  );

  useEffect(() => {
    player.open(sound).catch(() => problem.current());
    const background = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return;
      player.pause();
      setPlaying(false);
    });
    return () => {
      background.remove();
      player.close();
    };
  }, [player, sound]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTime(player.position()), LOOK_MS);
    return () => clearInterval(timer);
  }, [playing, player]);

  return {
    playing,
    /** Where the recording is, in seconds. */
    time,
    toggle: () => {
      if (playing) player.pause();
      else player.play();
      setPlaying(!playing);
    },
    seek: (to: number) => {
      player.seek(Math.max(0, to));
      setTime(Math.max(0, to));
    },
    /** Where the recording was when a finger touched the screen, by `performance.now()`. */
    timeAt: (touched: number) => (playing ? Math.max(0, player.position() - (performance.now() - touched) / 1000) : time),
  };
}
