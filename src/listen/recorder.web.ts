// Records with the microphone of the computer, for the browser preview.
import type { Recorder } from './recorder';

export type { Allowed, Recorder } from './recorder';

export function createRecorder(): Recorder {
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let sound: AudioContext | undefined;
  let meter: AnalyserNode | undefined;
  let full: ReturnType<typeof setTimeout> | undefined;
  let since = 0;
  const parts: Blob[] = [];
  const release = () => {
    clearTimeout(full);
    stream?.getTracks().forEach((track) => track.stop());
    void sound?.close();
    stream = recorder = sound = meter = undefined;
  };
  return {
    allowed: async () => {
      try {
        // These improve speech, and spoil music.
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        return 'yes';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'NotAllowedError') return 'no';
        throw new Error('No microphone was found.');
      }
    },
    start: async (mostSeconds, onFull) => {
      if (!stream) throw new Error('No microphone was found.');
      parts.length = 0;
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = ({ data }) => parts.push(data);
      recorder.start();
      since = performance.now();
      sound = new AudioContext();
      meter = sound.createAnalyser();
      sound.createMediaStreamSource(stream).connect(meter);
      full = setTimeout(onFull, mostSeconds * 1000);
    },
    level: () => {
      if (!meter) return 0;
      const wave = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(wave);
      return Math.min(1, wave.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
    },
    stop: async () => {
      const current = recorder;
      if (!current) {
        release();
        return null;
      }
      const seconds = (performance.now() - since) / 1000;
      await new Promise((done) => {
        current.onstop = done;
        current.stop();
      });
      release();
      return { uri: URL.createObjectURL(new Blob(parts, { type: current.mimeType })), seconds };
    },
  };
}
