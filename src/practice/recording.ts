// Keeps the text of practice mode and a recording together. See "Recordings: keeping and playing them" in PLAN.md.
import type { Player } from '@/listen/player';

import { clockAt, NO_TIMELINE, type Timeline } from './timeline';

/** Where the text was at the moment `at`, by `Date.now()`. */
export type Place = { time: number; at: number };

/** To catch up, the text goes twice as fast. When it got this many seconds further than that, it was moved. */
const JUMP = 0.3;
/** Two parts of the recording that follow each other don't leave a gap. */
const GAP = 0.05;
/** Players don't tell their place more exactly than this. */
const EXACT = 0.05;

/** The text went to another place, or left out a part, so the recording has to go there too. */
export function hasJumped(timeline: Timeline, before: Place, now: Place): boolean {
  const moved = now.time - before.time;
  if (moved < 0 || moved > (2 * (now.at - before.at)) / 1000 + JUMP) return true;
  return Math.abs(clockAt(timeline, now.time) - clockAt(timeline, before.time) - moved / timeline.scale) > GAP;
}

/** How many seconds the text is behind the recording. Below 0, it is ahead of it. */
export function behindBy(timeline: Timeline, text: Place, position: number, moment: number): number {
  const time = text.time + (moment - text.at) / 1000;
  const behind = (position - clockAt(timeline, time)) * timeline.scale;
  return Math.abs(behind) < EXACT ? 0 : behind;
}

/** After going to another place, a player needs this long until it tells the right one. */
const SEEK_MS = 300;
/** Android can't play slower or faster than this. The text waits for the recording then. */
const [SLOWEST, FASTEST] = [0.25, 4];

/** Plays a recording with the text. The recording leads: the text waits for it, or catches up. */
export function createCompanion(makePlayer: (onEnd: () => void) => Player, onBehind: (seconds: number) => void, moment: () => number = Date.now) {
  let timeline = NO_TIMELINE;
  let wanted = false;
  let isOpen = false;
  let isPlaying = false;
  let hasEnded = false;
  let soughtAt = 0;
  let pace = 1;
  let last: Place | null = null;
  const player = makePlayer(() => {
    hasEnded = true;
  });
  const pause = () => {
    if (isPlaying) player.pause();
    isPlaying = false;
    onBehind(0);
  };
  const goTo = (time: number) => {
    onBehind(0);
    player.seek(clockAt(timeline, time));
    player.setSpeed(Math.min(FASTEST, Math.max(SLOWEST, 1 / pace)));
    if (!isPlaying || hasEnded) player.play();
    isPlaying = true;
    hasEnded = false;
    soughtAt = moment();
  };
  return {
    /** Gives false when it can't be played. */
    open: async (sound: string): Promise<boolean> => {
      try {
        await player.open(sound);
        isOpen = true;
        return true;
      } catch {
        return false;
      }
    },
    close: () => {
      isOpen = isPlaying = false;
      player.close();
    },
    /** Whether the text moves, or is about to. */
    setWanted: (next: boolean) => {
      wanted = next;
      if (!next) pause();
    },
    /** How much longer the song takes than in the recording. The next start uses it. */
    setPace: (next: number) => {
      pace = next;
    },
    setTimeline: (next: Timeline) => {
      timeline = next;
      last = null;
    },
    start: (place: Place) => {
      last = place;
      if (wanted && isOpen) goTo(place.time);
      // The text waits for a recording that is still being opened.
      else onBehind(wanted ? -1 : 0);
    },
    move: (place: Place) => {
      if (!wanted) return pause();
      if (!isOpen) return onBehind(-1);
      if (!last || !isPlaying || hasJumped(timeline, last, place)) goTo(place.time);
      else if (hasEnded) onBehind(0);
      else if (moment() - soughtAt > SEEK_MS) onBehind(behindBy(timeline, place, player.position(), moment()));
      last = place;
    },
    stop: pause,
  };
}
