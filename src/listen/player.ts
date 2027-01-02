// Plays a recording on the phone. There is one player, because only one page plays at a time.
import { listenModule } from './module';

export type Player = {
  /** Opens a recording and gives its length in seconds. */
  open: (sound: string) => Promise<number>;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  /** 1 is the usual speed. The pitch stays the same. */
  setSpeed: (speed: number) => void;
  /** Where it is, in seconds. */
  position: () => number;
  close: () => void;
};

export function createPlayer(onEnd: () => void): Player {
  let events: { remove(): void } | undefined;
  return {
    open: (sound) => {
      events ??= listenModule().addListener('onEnd', onEnd);
      return listenModule().open(sound);
    },
    play: () => listenModule().play(),
    pause: () => listenModule().pause(),
    seek: (seconds) => listenModule().seek(seconds),
    setSpeed: (speed) => listenModule().setSpeed(speed),
    position: () => listenModule().position(),
    close: () => {
      events?.remove();
      events = undefined;
      listenModule().close();
    },
  };
}
