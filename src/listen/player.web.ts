// Plays a recording in the browser preview.
import type { Player } from './player';

export function createPlayer(onEnd: () => void): Player {
  const audio = new Audio();
  audio.addEventListener('ended', onEnd);
  return {
    open: (sound) =>
      new Promise((done, fail) => {
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration)) return done(audio.duration);
          // A recording made in the browser only knows its length after its end was looked for.
          audio.ondurationchange = () => {
            if (!Number.isFinite(audio.duration)) return;
            audio.ondurationchange = null;
            audio.currentTime = 0;
            done(audio.duration);
          };
          audio.currentTime = 1e7;
        };
        audio.onerror = () => fail(new Error("This file can't be played."));
        audio.src = sound;
      }),
    play: () => void audio.play().catch(() => onEnd()),
    pause: () => audio.pause(),
    seek: (seconds) => {
      audio.currentTime = seconds;
    },
    setSpeed: (speed) => {
      audio.defaultPlaybackRate = speed;
      audio.playbackRate = speed;
    },
    position: () => audio.currentTime,
    close: () => {
      audio.pause();
      audio.removeAttribute('src');
    },
  };
}
