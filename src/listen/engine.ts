// Hears a recording on the phone, with the module in modules/listen.
import { readHeard, Stopped, type Heard } from './engine-types';
import { listenModule } from './module';

export * from './engine-types';

/** `words` is the file for the words, or null to find only chords. `letters` are the numbers of its letters. */
export async function hear(sound: string, words: string | null, letters: readonly number[], onProgress: (share: number) => void, signal: AbortSignal): Promise<Heard> {
  const listen = listenModule();
  const events = listen.addListener('onProgress', ({ share }) => onProgress(share));
  const stop = () => listen.stop();
  signal.addEventListener('abort', stop);
  try {
    if (signal.aborted) throw new Stopped();
    const heard = await listen.hear(sound, words, letters);
    if (signal.aborted) throw new Stopped();
    return readHeard(heard, letters.length);
  } catch (error) {
    throw signal.aborted ? new Stopped() : error;
  } finally {
    signal.removeEventListener('abort', stop);
    events.remove();
  }
}
