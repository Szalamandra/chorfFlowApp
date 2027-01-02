// The whole way from a recording to its chords and lines. See the sections "Recordings" in PLAN.md.
import type { SongDoc } from '@/song/schema';

import { findChords, type Span } from './chords';
import { hear } from './engine';
import { findLines, type Sung } from './lines';
import { LETTER_NUMBERS } from './word-model';

/** What was found in a recording. Everything on the page follows from it, together with the corrections. */
export type Found = { sound: string; seconds: number; spans: Span[]; sung: Sung[]; withWords: boolean };

export const MOST_SECONDS = 15 * 60;

/** The share of the work that is done when the module has heard everything. */
const HEARD = 0.95;
/** After this long, the page may draw and hear a press on Stop. */
const BREATH_MS = 80;
const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

/** `words` is the file for the words, or null to find only chords. */
export async function findInRecording(song: SongDoc, sound: string, words: string | null, onProgress: (share: number) => void, signal: AbortSignal): Promise<Found> {
  const heard = await hear(sound, words, LETTER_NUMBERS, (share) => onProgress(share * HEARD), signal);
  const spans = findChords(heard.chords);
  const { letters } = heard;
  let last = performance.now();
  const sung = letters
    ? await findLines(song, letters, async (share) => {
        if (performance.now() - last < BREATH_MS) return;
        signal.throwIfAborted();
        onProgress(HEARD + share * (1 - HEARD));
        await breathe();
        last = performance.now();
      })
    : [];
  return { sound, seconds: heard.seconds, spans, sung, withWords: letters !== null };
}
