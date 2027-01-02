import type { SharedValue } from 'react-native-reanimated';

import type { Stop, Timeline } from '@/practice/timeline';

/** What the moving text tells: it was at `time` at the moment `at`, by `Date.now()`. */
export type Flow = { kind: 'start' | 'move' | 'stop'; time: number; at: number };

/** Connects the moving text of practice mode with something that sounds: the metronome or the recording. */
export type TextLink = {
  on: boolean;
  /** The text waits this many milliseconds before it moves, so that the first sound comes in time. */
  lead: SharedValue<number>;
  /** How often the text tells where it is, in seconds of the song. */
  every: number;
  /** How many seconds the text still has to catch up, or to wait when it is below 0. */
  behind: SharedValue<number>;
  onTimeline: (timeline: Timeline, stops: readonly Stop[]) => void;
  onFlow: (flow: Flow) => void;
};
