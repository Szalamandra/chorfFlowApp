// The native module in modules/listen. Only for the phone.
import { requireNativeModule } from 'expo';

import type { RawHeard } from './engine-types';

type Events = { onProgress: (event: { share: number }) => void; onEnd: () => void; onFull: () => void };

type ListenModule = {
  hear(sound: string, words: string | null, letters: readonly number[]): Promise<RawHeard>;
  stop(): void;
  open(sound: string): Promise<number>;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setSpeed(speed: number): void;
  position(): number;
  close(): void;
  record(file: string, mostSeconds: number): Promise<void>;
  level(): number;
  stopRecording(): Promise<number>;
  addListener<Name extends keyof Events>(name: Name, listener: Events[Name]): { remove(): void };
};

let loaded: ListenModule | undefined;
/** Loaded at its first use, so that the app starts without it. */
export const listenModule = () => (loaded ??= requireNativeModule<ListenModule>('Listen'));
