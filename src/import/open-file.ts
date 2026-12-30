// Finds out what a chosen file is, and reads it. See "Music files" in PLAN.md.
import { strFromU8, unzipSync } from 'fflate';

import { readMidi } from './midi';
import { readMusicXml } from './musicxml';
import { FileProblem, type Rounding, type Score } from './score';

const MB = 1024 * 1024;
export const MOST_BYTES = 10 * MB;
export const TOO_LARGE = 'The file is larger than 10 MB.';
/** Compressed files grow when they are opened. */
const MOST_UNPACKED = 40 * MB;

export type MusicFile = {
  /** What the app suggests, or null for a file that has a written rhythm. */
  rounding: Rounding | null;
  /** The notes. For a file with a written rhythm, they are always the same. */
  score: (rounding: Rounding | null) => Score;
};

const startsWith = (bytes: Uint8Array, text: string, at = 0) => [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

function decode(bytes: Uint8Array): string {
  const [first, second] = bytes;
  if ((first === 0xff && second === 0xfe) || (first === 0xfe && second === 0xff)) {
    const [low, high] = first === 0xff ? [0, 1] : [1, 0];
    const parts: string[] = [];
    let codes: number[] = [];
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      codes.push((bytes[i + low] ?? 0) | ((bytes[i + high] ?? 0) << 8));
      if (codes.length === 4096) {
        parts.push(String.fromCharCode(...codes));
        codes = [];
      }
    }
    return parts.join('') + String.fromCharCode(...codes);
  }
  const latin = /^[^>]*encoding=["'](iso-8859-1|latin1|windows-1252)["']/i.test(strFromU8(bytes.subarray(0, 200), true));
  return strFromU8(bytes, latin).replace(/^\uFEFF/, '');
}

function unpack(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  let tooLarge = false;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        const wanted = /\.(xml|musicxml|mscx)$/i.test(name);
        if (wanted && originalSize > MOST_UNPACKED) tooLarge = true;
        return wanted && originalSize <= MOST_UNPACKED;
      },
    });
  } catch {
    throw new FileProblem('The file is damaged and could not be unpacked.');
  }
  if (tooLarge) throw new FileProblem('This file is too large for the app.');
  if (Object.keys(files).some((name) => /\.mscx$/i.test(name))) throw new FileProblem("This is MuseScore's own format. In MuseScore, choose File, Export, and MusicXML, then open that file.");
  const container = files['META-INF/container.xml'];
  const named = container && /full-path=["']([^"']+)["']/.exec(decode(container))?.[1];
  const music = (named && files[named]) || Object.entries(files).find(([name]) => !name.startsWith('META-INF/'))?.[1];
  if (!music) throw new FileProblem('This compressed file has no music in it.');
  return decode(music);
}

/** Reads a music file, or throws a FileProblem that says why not. */
export function openMusicFile(bytes: Uint8Array): MusicFile {
  if (bytes.length === 0) throw new FileProblem('The file is empty.');
  if (bytes.length > MOST_BYTES) throw new FileProblem(TOO_LARGE);
  if (startsWith(bytes, '%PDF')) throw new FileProblem("This is a PDF. The app can't read notes from a picture. Look for a MusicXML or MIDI file of the piece.");
  if (startsWith(bytes, 'MThd') || (startsWith(bytes, 'RIFF') && startsWith(bytes, 'RMID', 8))) {
    const midi = readMidi(bytes);
    return { rounding: midi.rounding, score: (rounding) => midi.score(rounding ?? midi.rounding) };
  }
  const text = startsWith(bytes, 'PK') ? unpack(bytes) : decode(bytes);
  if (!/^\s*</.test(text)) throw new FileProblem('This is neither a MusicXML nor a MIDI file.');
  const score = readMusicXml(text);
  if (score.parts.length === 0) throw new FileProblem('The file has no notes for a piano.');
  return { rounding: null, score: () => score };
}
