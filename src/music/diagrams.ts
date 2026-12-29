// Draws a fretboard or a keyboard as an SVG picture. The screen and the PDF use the same drawings.
import type { ChordNotes } from './chord-notes';
import type { GuitarShape } from './guitar-shapes';
import { isBlackKey } from './note-names';
import { pitchOf } from './transpose';

type InstrumentColors = { fretboard: string; ivory: string; ebony: string; gold: string; onGold: string };
export type DiagramColors = InstrumentColors & {
  /** For the marks next to the instrument, which stand on the page itself. */
  ink: string;
};
/** `ratio` is the width divided by the height. */
export type Drawing = { svg: string; ratio: number };

export const svg = (width: number, height: number, parts: string[]): Drawing => ({
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`,
  ratio: width / height,
});
const rect = (x: number, y: number, width: number, height: number, fill: string, more = '') =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" ${more}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}"/>`;
/** Text around the middle of (x, y). Android's SVG has no vertical centring, so the baseline is moved instead. */
const label = (x: number, y: number, size: number, fill: string, text: string) =>
  `<text x="${x}" y="${y + size * 0.36}" font-size="${size}" font-weight="bold" font-family="sans-serif" text-anchor="middle" fill="${fill}">${text}</text>`;

const STRING_GAP = 26;
const FRET_GAP = 34;
const DOT = 11;
const MIN_FRETS = 4;

/** `small` leaves out the finger numbers, which would be too tiny to read, and makes the other marks bolder. */
export function drawGuitar({ frets, fingers, barres }: GuitarShape, colors: DiagramColors, small = false): Drawing {
  const pen = small ? 3.5 : 2;
  const pressed = frets.filter((fret): fret is number => fret !== null && fret > 0);
  const highest = Math.max(0, ...pressed);
  // Shapes near the nut start at the nut. The others start at their own lowest fret, with its number beside it.
  const first = highest <= MIN_FRETS ? 1 : Math.min(...pressed);
  const rows = Math.max(MIN_FRETS, highest - first + 1);
  const [left, top] = [30, 30];
  const boardWidth = STRING_GAP * 5 + 20;
  const boardHeight = FRET_GAP * rows;
  const stringX = (i: number) => left + 10 + STRING_GAP * i;
  const fretY = (fret: number) => top + FRET_GAP * (fret - first + 0.5);

  // The wood goes on a little above the nut, so that the nut stands out on a light page too.
  const nut = first === 1 ? 9 : 0;
  const parts = [rect(left, top - nut, boardWidth, boardHeight + nut, colors.fretboard, 'rx="4"')];
  for (let row = 1; row < rows; row++) parts.push(line(left, top + FRET_GAP * row, left + boardWidth, top + FRET_GAP * row, colors.ivory, 1));
  if (first === 1) parts.push(rect(left, top - 6, boardWidth, 6, colors.ivory));
  else parts.push(label(left - (small ? 17 : 15), fretY(first), small ? 28 : 15, colors.ink, String(first)));
  // The lowest string is the thickest.
  for (let i = 0; i < 6; i++) parts.push(line(stringX(i), top, stringX(i), top + boardHeight, colors.ivory, 2.6 - i * 0.32));

  const underBarre = new Set<number>();
  for (const fret of barres) {
    const on = frets.flatMap((played, i) => (played === fret ? [i] : []));
    const finger = fingers[on[0] ?? -1];
    const held = on.filter((i) => fingers[i] === finger);
    const [from, to] = [held[0], held.at(-1)];
    if (from === undefined || to === undefined || from === to) continue;
    held.forEach((i) => underBarre.add(i));
    const x = stringX(from) - DOT;
    parts.push(rect(x, fretY(fret) - DOT, stringX(to) + DOT - x, DOT * 2, colors.gold, `rx="${DOT}"`));
    if (finger && !small) parts.push(label(stringX(from), fretY(fret), 14, colors.onGold, String(finger)));
  }
  frets.forEach((fret, i) => {
    const x = stringX(i);
    if (fret === null) {
      parts.push(line(x - 5, 5, x + 5, 15, colors.ink, pen), line(x + 5, 5, x - 5, 15, colors.ink, pen));
    } else if (fret === 0) {
      parts.push(`<circle cx="${x}" cy="10" r="5.5" fill="none" stroke="${colors.ink}" stroke-width="${pen}"/>`);
    } else if (!underBarre.has(i)) {
      parts.push(`<circle cx="${x}" cy="${fretY(fret)}" r="${DOT}" fill="${colors.gold}"/>`);
      if (fingers[i] && !small) parts.push(label(x, fretY(fret), 14, colors.onGold, String(fingers[i])));
    }
  });
  return svg(left + boardWidth + 10, top + boardHeight + 6, parts);
}

/** What a screen reader says for a shape, from the lowest string to the highest. */
export function describeShape({ frets }: GuitarShape): string {
  return `Strings from low to high: ${frets.map((fret) => (fret === null ? 'muted' : fret === 0 ? 'open' : `fret ${fret}`)).join(', ')}`;
}

export type PianoKey = { midi: number; name: string };
/** The first and the last key that a keyboard has to show. */
export type PianoRange = { from: number; to: number };

/** How far it is from one pitch up to the next key that plays another one, from 0 to 11. */
const upTo = (from: number, to: number) => (((to - from) % 12) + 12) % 12;

/** The notes of a chord as keys, going upwards from the root or from `lowest`, with a bass note below them. */
export function pianoKeys({ notes, bass }: ChordNotes, lowest = notes[0]): PianoKey[] {
  const start = pitchOf(lowest ?? 'C');
  const above = notes.toSorted((a, b) => upTo(start, pitchOf(a)) - upTo(start, pitchOf(b)));
  let last = bass === undefined ? 59 : 47;
  return [...(bass === undefined ? [] : [bass]), ...(lowest === notes[0] ? notes : above)].map((name) => {
    // The first key above the last one that plays this note.
    last += 1 + upTo(last + 1, pitchOf(name));
    return { midi: last, name };
  });
}

const WHITE = 28;
const BLACK = 18;
const WHITE_HEIGHT = 118;
const BLACK_HEIGHT = 74;

export const rangeOf = (keys: readonly PianoKey[]): PianoRange => ({ from: Math.min(...keys.map(({ midi }) => midi)), to: Math.max(...keys.map(({ midi }) => midi)) });

/** Shows at least `range`. `small` leaves out the names on the keys, which would be too tiny to read. */
export function drawPiano(keys: readonly PianoKey[], colors: DiagramColors, small = false, range?: PianoRange): Drawing {
  const own = rangeOf(keys);
  let [from, to] = [Math.min(own.from, range?.from ?? own.from), Math.max(own.to, range?.to ?? own.to)];
  // Keyboards look complete when they begin with C or F and end with E or B.
  while (![0, 5].includes(from % 12)) from--;
  while (![4, 11].includes(to % 12)) to++;

  const names = new Map(keys.map(({ midi, name }) => [midi, name]));
  const white: string[] = [];
  const black: string[] = [];
  let x = 1;
  for (let midi = from; midi <= to; midi++) {
    const name = names.get(midi);
    const size = (text: string) => (text.length > 1 ? 11 : 14);
    if (isBlackKey(midi)) {
      black.push(rect(x - BLACK / 2, 1, BLACK, BLACK_HEIGHT, name ? colors.gold : colors.ebony, `rx="3" stroke="${colors.ebony}" stroke-width="1"`));
      if (name && !small) black.push(label(x, BLACK_HEIGHT - 14, size(name), colors.onGold, name));
    } else {
      white.push(rect(x, 1, WHITE, WHITE_HEIGHT, name ? colors.gold : colors.ivory, `rx="3" stroke="${colors.ebony}" stroke-width="1"`));
      if (name && !small) white.push(label(x + WHITE / 2, WHITE_HEIGHT - 16, size(name), colors.onGold, name));
      x += WHITE;
    }
  }
  return svg(x + 1, WHITE_HEIGHT + 2, [...white, ...black]);
}
