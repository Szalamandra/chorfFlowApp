// Records with the microphone of the phone. See "Recordings: listening with the microphone" in PLAN.md.
import { PermissionsAndroid } from 'react-native';

import { newRecording } from './files';
import { listenModule } from './module';

/** What became of the question whether the app may listen. After "never", only the settings of Android can change it. */
export type Allowed = 'yes' | 'no' | 'never';

export type Recorder = {
  allowed: () => Promise<Allowed>;
  /** Begins to record. `onFull` is called when `mostSeconds` are over. */
  start: (mostSeconds: number, onFull: () => void) => Promise<void>;
  /** The loudest moment since the last question, from 0 to 1. */
  level: () => number;
  /** Ends the recording. Gives null when nothing was recorded. */
  stop: () => Promise<{ uri: string; seconds: number } | null>;
};

export function createRecorder(): Recorder {
  const listen = listenModule();
  let uri = '';
  let events: { remove(): void } | undefined;
  return {
    allowed: async () => {
      const { GRANTED, DENIED } = PermissionsAndroid.RESULTS;
      const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      return answer === GRANTED ? 'yes' : answer === DENIED ? 'no' : 'never';
    },
    start: async (mostSeconds, onFull) => {
      uri = newRecording();
      await listen.record(uri, mostSeconds);
      events = listen.addListener('onFull', onFull);
    },
    level: () => listen.level(),
    stop: async () => {
      events?.remove();
      events = undefined;
      const seconds = await listen.stopRecording();
      return seconds > 0 ? { uri, seconds } : null;
    },
  };
}
