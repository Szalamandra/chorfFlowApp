import { newStart, steadyBeats, type Speed } from './beats';
import type { Player } from './player';

/** Plays steady beats that can change their speed on the way. */
export function createSteady(player: Player) {
  let now: { start: number; speed: Speed } = { start: 0, speed: { bpm: 100, timeSignature: { beats: 4, unit: 4 } } };
  return {
    /** The first beat is heard at `moment`, in seconds of `Date.now()`, or as soon after it as possible. */
    start(speed: Speed, moment: number) {
      now = { start: 0, speed };
      player.start(steadyBeats(speed), 0, moment, true);
    },
    /** Goes on at another speed. Does nothing while nothing runs. */
    change(speed: Speed) {
      const heard = player.position();
      if (heard === null) return;
      now = { start: newStart(now.start, heard, now.speed, speed), speed };
      player.change(steadyBeats(speed, now.start));
    },
  };
}
