import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import { barBeats, type Beats, type Speed } from '@/metronome/beats';
import { barsOf, linesOf, type SongClock } from '@/practice/song-clock';
import type { Stop, Timeline } from '@/practice/timeline';
import { shownItems, type ShownSection } from '@/song/shown';

import type { Flow, TextLink } from '../practice/text-link';
import type { Metronome } from './use-metronome';

type Options = {
  metronome: Metronome;
  on: boolean;
  /** The text moves, or is about to. */
  running: boolean;
  speed: Speed;
  clock: SongClock['clock'];
  sections: readonly ShownSection[];
};

/** Keeps the click with the text. See "Metronome" in PLAN.md. */
export function usePracticeClick({ metronome: { player, steady, lead }, on, running, speed, clock, sections }: Options): TextLink {
  // The click follows the text, so the text never waits for it.
  const behind = useSharedValue(0);
  const bars = useRef<Beats>(() => []);
  const latest = useRef({ playing: false, byBars: false, speed });
  const counts = useMemo(
    () => new Map(sections.flatMap(({ lines }) => shownItems(lines).flatMap((item) => linesOf(item).map((id) => [id, barsOf(item)?.timeSignature.beats ?? 0] as const)))),
    [sections],
  );

  useEffect(() => {
    latest.current = { playing: on && running, byBars: clock === 'bars', speed };
    // The app in the background draws nothing, so the text couldn't tell that it stopped.
    if (!on || !running) player.stop();
    else if (clock !== 'bars') steady.change(speed);
  }, [player, steady, on, running, clock, speed]);
  useEffect(() => {
    if (!on) return;
    player.wake();
    return () => player.rest();
  }, [player, on]);

  const onTimeline = useCallback(
    (timeline: Timeline, stops: readonly Stop[]) => {
      bars.current = barBeats(
        timeline,
        stops.map(({ lines }) => counts.get(lines[0] ?? '') ?? 0),
      );
    },
    [counts],
  );
  const onFlow = useCallback(
    ({ kind, time, at }: Flow) => {
      const { playing, byBars, speed: now } = latest.current;
      if (kind === 'stop' || !playing) player.stop();
      else if (kind === 'move') {
        if (byBars) player.follow(bars.current, time, at / 1000);
      } else if (byBars) player.start(bars.current, time, at / 1000, false);
      else steady.start(now, at / 1000);
    },
    [player, steady],
  );
  return useMemo(() => ({ on, lead, every: 1, behind, onTimeline, onFlow }), [on, lead, behind, onTimeline, onFlow]);
}
