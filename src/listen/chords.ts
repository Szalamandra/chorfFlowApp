// From the scores of the chord model to chords. See "Recordings: finding the chords" in PLAN.md.
import { chooseAccidentals, NOTES, pitchOf, transposeKey, type Accidentals } from '@/music/transpose';
import { chordsOf } from '@/song/chords-of';
import type { Chord, SongDoc } from '@/song/schema';

/** What the chord model heard: 170 scores for each frame. The last two stand for a chord without a name, and for none. A frame is so many seconds long. */
export type ChordScores = { frame: number; values: Float32Array };

/** The kinds of chords that the model knows, in its order. */
const KINDS = ['m', '', 'dim', 'aug', 'm6', '6', 'm7', 'mmaj7', 'maj7', '7', 'dim7', 'm7b5', 'sus2', 'sus4'] as const;
type Kind = (typeof KINDS)[number];

/** A chord that sounds from one second to another. A part without a chord isn't in the list. */
export type Span = { from: number; to: number; pitch: number; kind: Kind };

const SCORES = 170;
const CHORDS = 12 * KINDS.length;

/** What a change of the chord costs, as a logarithm. It keeps single frames from standing out. */
const CHANGE = 8;
/** What a part without a chord, or with one that the model can't name, costs. It often hears that in quiet playing. */
const QUIET = 2;
const SHORTEST = 0.5;

/** For each frame the number of its chord: the best way through all of them, with a price for each change. */
function bestWay({ values }: ChordScores): Uint8Array {
  const frames = Math.floor(values.length / SCORES);
  const back = new Uint8Array(frames * SCORES);
  let total = new Float64Array(SCORES);
  for (let t = 0; t < frames; t++) {
    const row = t * SCORES;
    let most = -Infinity;
    for (let c = 0; c < SCORES; c++) most = Math.max(most, values[row + c]!);
    let sum = 0;
    for (let c = 0; c < SCORES; c++) sum += Math.exp(values[row + c]! - most);
    const all = most + Math.log(sum);
    let best = 0;
    for (let c = 1; c < SCORES; c++) if (total[c]! > total[best]!) best = c;
    const next = new Float64Array(SCORES);
    for (let c = 0; c < SCORES; c++) {
      const stays = total[c]! >= total[best]! - CHANGE;
      back[row + c] = stays ? c : best;
      next[c] = (stays ? total[c]! : total[best]! - CHANGE) + values[row + c]! - all - (c < CHORDS ? 0 : QUIET);
    }
    total = next;
  }
  const way = new Uint8Array(frames);
  let chord = total.indexOf(Math.max(...total));
  for (let t = frames - 1; t >= 0; t--) {
    way[t] = chord;
    chord = back[t * SCORES + chord]!;
  }
  return way;
}

/** The chords of a recording from its start to its end. Two chords in a row are never the same. */
export function findChords(scores: ChordScores): Span[] {
  const way = bestWay(scores);
  const runs: { chord: number; from: number; to: number }[] = [];
  way.forEach((chord, t) => {
    const last = runs.at(-1);
    if (last?.chord === chord) last.to = t + 1;
    else runs.push({ chord, from: t, to: t + 1 });
  });
  const kept: typeof runs = [];
  let from = 0;
  for (const run of runs) {
    const last = kept.at(-1);
    if (last && ((run.to - run.from) * scores.frame < SHORTEST || last.chord === run.chord)) last.to = run.to;
    else if ((run.to - from) * scores.frame < SHORTEST) continue;
    else kept.push({ ...run, from: last ? run.from : from });
    from = run.to;
  }
  return kept
    .filter(({ chord }) => chord < CHORDS)
    .map(({ chord, from: start, to }) => ({ from: start * scores.frame, to: to * scores.frame, pitch: Math.floor(chord / KINDS.length), kind: KINDS[chord % KINDS.length]! }));
}

const SIMPLE: Record<Kind, Kind> = { m: 'm', '': '', dim: 'm', aug: '', m6: 'm', '6': '', m7: 'm7', mmaj7: 'm', maj7: '', '7': '7', dim7: 'm', m7b5: 'm7', sus2: '', sus4: '' };

/** Keeps the root, minor and 7. Neighbours that are the same after that become one. */
export function simplify(spans: readonly Span[]): Span[] {
  const simple: Span[] = [];
  for (const span of spans) {
    const kind = SIMPLE[span.kind];
    const last = simple.at(-1);
    if (last && last.pitch === span.pitch && last.kind === kind && span.from - last.to < 1e-6) simple[simple.length - 1] = { ...last, to: span.to };
    else simple.push({ ...span, kind });
  }
  return simple;
}

/** The major and minor chords of a major key, in half tones above its root. */
const OWN: readonly (readonly [number, boolean])[] = [[0, false], [2, true], [4, true], [5, false], [7, false], [9, true]];

/** The key that the chords fit best, as it sounds, or null without any chord. */
export function suggestKey(spans: readonly Span[]): string | null {
  const time = new Map<string, number>();
  const nameOf = (pitch: number, minor: boolean) => `${pitch % 12}${minor ? 'm' : ''}`;
  for (const { from, to, pitch, kind } of simplify(spans)) {
    const name = nameOf(pitch, kind.startsWith('m'));
    time.set(name, (time.get(name) ?? 0) + to - from);
  }
  if (time.size === 0) return null;
  const timeOf = (pitch: number, minor: boolean) => time.get(nameOf(pitch, minor)) ?? 0;
  const keys = NOTES.sharp.map((_, root) => ({
    root,
    own: OWN.reduce((sum, [above, minor]) => sum + timeOf(root + above, minor), 0),
    major: timeOf(root, false),
    minor: timeOf(root + 9, true),
  }));
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const best = keys.reduce((a, b) => {
    if (!near(a.own, b.own)) return b.own > a.own ? b : a;
    return Math.max(b.major, b.minor) > Math.max(a.major, a.minor) + 1e-6 ? b : a;
  });
  const minor = best.minor > best.major + 1e-6;
  // C and Cm are moved, because that also finds the usual name of the key.
  return transposeKey(minor ? 'Cm' : 'C', minor ? best.root + 9 : best.root);
}

/** The key as a guitarist plays it. */
export const playedKey = (sounding: string, capo: number): string => transposeKey(sounding, -capo);

/** Names the chords as the song stores them: as the shapes that are played with its capo. */
export function chordNamer(song: SongDoc, key: string | undefined = song.meta.key): (span: Pick<Span, 'pitch' | 'kind'>) => Chord {
  const accidentals: Accidentals = chooseAccidentals(key, 0, chordsOf(song));
  return ({ pitch, kind }) => ({ root: NOTES[accidentals][(pitch - song.meta.capo + 12) % 12]!, suffix: kind });
}

/** The pitch of a chord that is written in the song, as it sounds, or null for a mark such as "N.C.". */
export const soundingPitch = (chord: Chord, capo: number): number | null => ('text' in chord ? null : (pitchOf(chord.root) + capo) % 12);
