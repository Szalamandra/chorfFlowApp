// Hears a recording in the browser preview, with the helper program on the same computer: npm run listen
import { readHeard, Stopped, type Heard, type RawHeard } from './engine-types';

export * from './engine-types';

const HELPER = 'http://127.0.0.1:8099/';

type Line = { share?: number; problem?: string; seconds?: number; cents: number; chordFrame: number; letterFrame: number; chords: number; letters: number };

export async function hear(sound: string, words: string | null, letters: readonly number[], onProgress: (share: number) => void, signal: AbortSignal): Promise<Heard> {
  try {
    const body = await (await fetch(sound)).blob();
    const answer = await fetch(words ? `${HELPER}?letters=${letters.join(',')}` : HELPER, { method: 'POST', body, signal, headers: { 'Content-Type': 'application/octet-stream' } }).catch((error: unknown) => {
      throw signal.aborted ? error : new Error('The helper of the browser preview isn’t running. Start it with "npm run listen".');
    });
    const reader = answer.body!.getReader();
    let rest = new Uint8Array(0);
    let info: Line | undefined;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const joined = new Uint8Array(rest.length + value.length);
      joined.set(rest);
      joined.set(value, rest.length);
      rest = joined;
      // The numbers begin after the line about the result.
      while (!info) {
        const end = rest.indexOf(10);
        if (end < 0) break;
        const line = JSON.parse(new TextDecoder().decode(rest.subarray(0, end))) as Line;
        rest = rest.slice(end + 1);
        if (line.problem) throw new Error(line.problem);
        if (line.share !== undefined) onProgress(line.share);
        else info = line;
      }
    }
    if (!info) throw new Error('The helper of the browser preview stopped early.');
    const chords = rest.subarray(0, info.chords * 4);
    const raw: RawHeard = { ...info, seconds: info.seconds ?? 0, chords, letters: info.letters > 0 ? rest.subarray(info.chords * 4, (info.chords + info.letters) * 4) : null };
    return readHeard(raw, letters.length);
  } catch (error) {
    throw signal.aborted ? new Stopped() : error;
  }
}
