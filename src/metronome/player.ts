// Plays the beats of a metronome. See "Metronome" in PLAN.md.
//
// Every click is handed to the phone's audio clock about a second before it is heard. So the clicks stay even while
// the rest of the app is busy. There are two clocks here: that of the sound, and the usual one, which the text and
// the lights go by.
import { AudioContext, type AudioBuffer, type AudioBufferSourceNode } from 'react-native-audio-api';

import type { Beat, Beats } from './beats';

/** A beat with the moment when it is heard, by `Date.now()`. */
export type LitBeat = { at: number; beat: number; of: number };

type Options = {
  /** Gets the beats that light up next, together with the one that is lit now. */
  onLights: (beats: LitBeat[]) => void;
  /** Gets how many milliseconds a start has to be known in advance, so that its first click comes in time. */
  onLead: (milliseconds: number) => void;
  /** Sound can't be played. The lights go on without it. */
  onProblem: () => void;
};

type Run = {
  beats: Beats;
  /** The time of the clock when the beats are at 0. */
  offset: number;
  /** How long a sound takes from the app to the ear. */
  delay: number;
  /** Everything before this time of the beats is planned. */
  until: number;
  clicks: { at: number; source: AudioBufferSourceNode }[];
  lights: Beat[];
};

/** Smaller changes of the delay are only noise. */
const DELAY_STEP = 0.015;
const TICK_MS = 100;
/** How far ahead beats are planned, in seconds. */
const AHEAD = 1;
/** What is closer than this can't be changed any more. */
const SOON = 0.03;
/** A click that is later than this is left out. */
const LATEST = 0.06;
/** Two clocks that are further apart than this didn't drift: something paused or jumped. */
const JUMP = 0.05;
export const LEAD_MS = 130;
/** Headphones without a cable can need this long. */
const LONGEST_DELAY = 0.5;

/** A short, woody click. The first one of a bar is higher and louder. */
function makeClick(context: AudioContext, first: boolean): AudioBuffer {
  const { sampleRate } = context;
  const pitch = first ? 1760 : 1175;
  const samples = new Float32Array(Math.round(sampleRate * 0.07));
  for (let i = 0; i < samples.length; i++) {
    const time = i / sampleRate;
    const wave = Math.sin(2 * Math.PI * pitch * time) + 0.4 * Math.sin(2 * Math.PI * pitch * 2.4 * time);
    samples[i] = (first ? 0.65 : 0.5) * wave * Math.min(1, time / 0.001) * Math.exp(-time / 0.012);
  }
  const click = context.createBuffer(1, samples.length, sampleRate);
  click.copyToChannel(samples, 0);
  return click;
}

export function createPlayer({ onLights, onLead, onProblem }: Options) {
  let sound = true;
  let broken = false;
  let audio: { context: AudioContext; first: AudioBuffer; other: AudioBuffer } | null = null;
  /** The clock of the sound minus the usual one, in seconds. */
  let skew: number | null = null;
  /** How often it was measured since it last jumped. */
  let seenTimes = 0;
  let lead = LEAD_MS;
  let timer: ReturnType<typeof setInterval> | null = null;
  let run: Run | null = null;

  const usual = () => Date.now() / 1000;
  const audible = () => (sound && !broken ? audio : null);
  const now = () => audible()?.context.currentTime ?? usual();
  /** A moment of the usual clock, by the clock that is used. */
  const clockAt = (moment: number) => moment + (audible() ? (skew ?? 0) : 0);
  const delay = () => {
    const seconds = audible()?.context.outputLatency ?? 0;
    return seconds > 0 ? Math.min(seconds, LONGEST_DELAY) : 0;
  };

  /** The sound's clock moves in small steps, so its difference to the usual one is averaged. */
  function compare() {
    const current = audible();
    if (!current) return;
    const seen = current.context.currentTime - usual();
    if (skew === null || Math.abs(seen - skew) > JUMP) [skew, seenTimes] = [seen, 1];
    else {
      seenTimes += 1;
      skew += (seen - skew) * Math.max(0.02, 1 / seenTimes);
    }
    const wait = delay();
    // It is unknown until the sound runs, and other headphones change it. The clicks stay even, and the lights follow.
    if (run && Math.abs(wait - run.delay) > DELAY_STEP) {
      run.offset += wait - run.delay;
      run.delay = wait;
    }
    const needed = LEAD_MS + wait * 1000;
    if (Math.abs(needed - lead) > DELAY_STEP * 1000) {
      lead = needed;
      onLead(lead);
    }
  }

  function showLights() {
    if (!run) return onLights([]);
    const { offset, lights } = run;
    const heard = now() - offset;
    const lit = lights.findLastIndex(({ at }) => at <= heard);
    if (lit > 0) lights.splice(0, lit);
    const back = clockAt(0);
    onLights(lights.map(({ at, beat, of }) => ({ at: (at + offset - back) * 1000, beat, of })));
  }

  function plan() {
    if (!run) return;
    const current = audible();
    const clock = now();
    run.clicks = run.clicks.filter(({ at }) => at > clock - 1);
    const to = clock + AHEAD - run.offset + run.delay;
    if (to > run.until) {
      const beats = run.beats(run.until, to);
      run.until = to;
      run.lights.push(...beats);
      for (const { at: time, beat } of current ? beats : []) {
        const at = time + run.offset - run.delay;
        if (!current || at < clock - LATEST) continue;
        const source = current.context.createBufferSource();
        source.buffer = beat === 0 ? current.first : current.other;
        source.connect(current.context.destination);
        source.start(Math.max(at, 0));
        run.clicks.push({ at, source });
      }
    }
    showLights();
  }

  /** Takes back everything that isn't about to be heard, and plans it again. */
  function planAgain(changes: Partial<Run>) {
    if (!run) return;
    const edge = now() + SOON;
    const taken = run.clicks.filter(({ at }) => at >= edge);
    for (const { source } of taken) {
      source.stop();
      source.disconnect();
    }
    Object.assign(run, changes);
    run.clicks = run.clicks.filter((click) => !taken.includes(click));
    run.until = edge - run.offset + run.delay;
    const { until } = run;
    run.lights = run.lights.filter(({ at }) => at < until);
    plan();
  }

  function tick() {
    compare();
    plan();
  }

  /** Takes back every click that hasn't begun. */
  function silence() {
    if (!run) return;
    const clock = now();
    for (const { at, source } of run.clicks)
      if (at > clock) {
        source.stop();
        source.disconnect();
      }
    run.clicks = [];
  }

  function stop() {
    if (!run) return;
    silence();
    run = null;
    showLights();
  }

  /** Changes something that also changes the clock. The beats go on where they are. */
  function changeClock(change: () => void) {
    const heard = run && now() - run.offset;
    silence();
    change();
    if (heard !== null) planAgain({ offset: now() - heard, delay: delay() });
  }

  const fail = () => {
    if (broken) return;
    changeClock(() => {
      broken = true;
    });
    onProblem();
  };

  /** Gets the sound ready. A phone needs a moment for that, so it is done before the first click. */
  function wake() {
    timer ??= setInterval(tick, TICK_MS);
    if (!sound || broken) return;
    try {
      if (!audio) {
        // The clicks are planned far ahead, so even beats matter more than a quick answer.
        const context = new AudioContext({ latencyHint: 'balanced' });
        audio = { context, first: makeClick(context, true), other: makeClick(context, false) };
        // Such as when headphones were pulled out, and the phone couldn't change over by itself.
        context.onerror = () => void context.resume().catch(fail);
      }
      if (audio.context.state !== 'running') audio.context.resume().catch(fail);
    } catch {
      fail();
    }
    compare();
  }

  /** Stops, and lets go of the sound until it is needed again. */
  function rest() {
    stop();
    if (timer !== null) clearInterval(timer);
    timer = null;
    skew = null;
    if (audio?.context.state === 'running') audio.context.suspend().catch(() => {});
  }

  return {
    wake,
    rest,
    stop,

    /**
     * Starts the beats, so that `time` of them is heard at `moment` of the usual clock, in seconds. `movable` beats
     * start a little later when there isn't enough time left. Others have to stay with the text.
     */
    start(beats: Beats, time: number, moment: number, movable: boolean) {
      stop();
      wake();
      const wait = delay();
      const wished = clockAt(moment) - time;
      const offset = movable ? Math.max(wished, now() + SOON + wait - time) : wished;
      run = { beats, offset, delay: wait, until: time, clicks: [], lights: [] };
      plan();
    },

    /** Goes on with other beats at the same time. */
    change: (beats: Beats) => planAgain({ beats }),

    /** Keeps the beats with a text that is at `time` at `moment`. */
    follow(beats: Beats, time: number, moment: number) {
      if (!run) return;
      const offset = clockAt(moment) - time;
      const apart = offset - run.offset;
      if (beats !== run.beats || Math.abs(apart) > JUMP) {
        run.lights = run.lights.map((light) => ({ ...light, at: light.at - apart }));
        planAgain({ beats, offset });
      }
      // The clocks of the sound and of the screen drift apart very slowly.
      else run.offset += apart * 0.1;
    },

    /** The time of the beats that is heard now, or null when nothing runs. */
    position: () => (run ? now() - run.offset : null),

    setSound(on: boolean) {
      if (on === sound) return;
      changeClock(() => {
        sound = on;
        if (on && timer !== null) wake();
      });
      if (!on && audio?.context.state === 'running') audio.context.suspend().catch(() => {});
    },

    close() {
      rest();
      audio?.context.close().catch(() => {});
      audio = null;
    },
  };
}

export type Player = ReturnType<typeof createPlayer>;
