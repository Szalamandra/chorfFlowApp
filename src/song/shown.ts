// The lines a song shows with its view settings. See "What a song shows" in PLAN.md.
import type { ChordName, NamedChart } from '@/music/chart-layout';
import { formatChord, formatNote, type ChordNaming } from '@/music/chord';
import { rangeOf, type PianoKey, type PianoRange } from '@/music/diagrams';
import { countLetters } from '@/music/graphemes';
import { chordKey, closePositions, guitarVoicing, pianoVoicing, type GuitarVoicing } from '@/music/inversions';
import type { PlacedChord } from '@/music/layout';
import { createTransposer, movePiano, pianoAccidentals, pianoKey, pitchOf, type Accidentals } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';

import { chordsOf } from './chords-of';
import { isTabLine } from './import-text';
import type { ChartBlock, Chord, LyricLine, PianoBlock, SongDoc, TabBlock } from './schema';
import { partsOf, shownShift } from './view';

export type ShownLine = { id: string; text: string; chords: PlacedChord[] };
type ShownTab = { id: string; tab: TabBlock };
/** Piano notes in the key on the screen. */
export type ShownPiano = {
  id: string;
  piano: PianoBlock;
  accidentals: Accidentals;
  /** How to write them as sheet music, or null for blocks. */
  sheet: { key: string | undefined; names: boolean } | null;
};
type ShownChart = { id: string; chart: NamedChart };
/** `label` is null when it is hidden or empty. */
export type ShownSection = { id: string; label: string | null; lines: (ShownLine | ShownTab | ShownPiano | ShownChart)[] };
/** How to play a chord on the instrument of the song. The other one is null, and so is a chord that the app can't show. */
type Voicing = {
  guitar: GuitarVoicing | null;
  piano: PianoKey[] | null;
  /** The lowest note, when it is neither the root nor written in the song. */
  inverted: string | null;
};
export type ShownChord = {
  /** The chord in the song. */
  stored: Chord;
  /** The one on the screen, in the chosen key. */
  shown: Chord;
  /** With its lowest note, where the view asks for it. */
  name: string;
  /** Worked out when it is needed, because the guitar shapes take time to load. */
  voicing: () => Voicing;
};

export type ShownSong = {
  /** The key on the screen, if the song has one. */
  key: string | undefined;
  sections: ShownSection[];
  /** Every chord once, by its name in the chosen key, without an added lowest note. Marks such as "N.C." have nothing to open. */
  chords: Map<string, ShownChord>;
  /** The part of the piano that all diagrams show, when the chords stand close together. */
  pianoRange: PianoRange | undefined;
  /** The chords are in another key than the tabs, which stay as they are written. */
  tabsInOwnKey: boolean;
};

export const TABS_IN_OWN_KEY = 'The guitar tabs stay in the key they were written in.';

/** The details that stand in one line under a title. */
export function songFacts({ bpm, timeSignature, capo }: SongDoc['meta'], instrument: SongViewPrefs['instrument']): string[] {
  return [
    ...(bpm ? [`${bpm} BPM`] : []),
    `${timeSignature.beats}/${timeSignature.unit}`,
    ...(capo > 0 ? [instrument === 'guitar' ? `capo ${capo}` : `as it sounds with a guitar on capo ${capo}`] : []),
  ];
}

/** Names the lowest note of a chord, where its name doesn't do that. */
export function lowestToTell({ shown, name, voicing }: ShownChord, naming: ChordNaming): string | null {
  const { inverted } = voicing();
  return inverted !== null && name === formatChord(shown, naming) ? `Lowest note ${formatNote(inverted, naming)}` : null;
}

/** A chart with the names of its chords on the screen. */
export const nameChart = ({ id, timeSignature, measures }: ChartBlock, nameOf: (chord: Chord) => ChordName): NamedChart => ({
  id,
  timeSignature,
  measures: measures.map((bar) => ({ id: bar.id, chords: bar.chords.map(({ id: chordId, tick, chord }) => ({ id: chordId, tick, ...nameOf(chord) })) })),
});

export type SongParts = Pick<SongViewPrefs, 'layers' | 'transpose' | 'instrument' | 'inversions' | 'notation'> & {
  /** Shows tabs and piano notes together, as in a full arrangement. */
  everyPart?: boolean;
};

/** What `inverted` says about the lowest string or key. */
function invertedNote(chord: Chord, lowest: string | undefined): string | null {
  if ('text' in chord || chord.bass || lowest === undefined || pitchOf(lowest) === pitchOf(chord.root)) return null;
  return lowest;
}

export function showSong(song: SongDoc, view: SongParts, naming: ChordNaming): ShownSong {
  const { layers, instrument, inversions, notation } = view;
  const transposer = createTransposer(song, shownShift(song.meta.capo, view));
  const keyOf = (chord: Chord) => formatChord(transposer.chord(chord), naming);

  const all = chordsOf(song).filter((chord) => 'root' in chord);
  const choiceOf = (chord: Chord) => inversions[instrument][chordKey(chord)];
  const close = instrument === 'piano' && inversions.close ? closePositions(all.map((chord) => ({ key: chordKey(chord), chord: transposer.chord(chord), choice: choiceOf(chord) }))) : null;

  const chords = new Map<string, ShownChord>();
  for (const stored of all) {
    const key = keyOf(stored);
    if (chords.has(key)) continue;
    const chord = transposer.chord(stored);
    let found: Voicing | undefined;
    const voicing = () => {
      if (found) return found;
      const guitar = instrument === 'guitar' ? guitarVoicing(chord, choiceOf(stored)) : null;
      const piano = instrument === 'piano' ? (close?.get(chordKey(stored)) ?? pianoVoicing(chord, choiceOf(stored))) : null;
      return (found = { guitar, piano, inverted: invertedNote(chord, guitar?.lowest ?? piano?.[0]?.name) });
    };
    const bass = inversions.inNames ? voicing().inverted : null;
    chords.set(key, { stored, shown: chord, name: bass === null ? key : formatChord({ ...chord, bass }, naming), voicing });
  }
  const nameOf = (chord: Chord): ChordName => {
    const key = keyOf(chord);
    const name = chords.get(key)?.name ?? key;
    return name === key ? { name } : { name, key };
  };

  const showLine = (line: LyricLine): ShownLine | null => {
    const text = layers.lyrics ? line.text : '';
    const marks = layers.chords ? line.chords.map(({ at, chord }) => ({ at, ...nameOf(chord) })) : [];
    // Without its chords, or without its words, a line can be empty.
    if (marks.length === 0 && (!layers.lyrics || line.chords.length > 0) && text.trim() === '') return null;
    return { id: line.id, text, chords: marks };
  };

  // Tabs are for guitarists, and piano notes for pianists.
  const tabs = layers.tabs && (view.everyPart || view.instrument === 'guitar');
  const piano = layers.piano && (view.everyPart || view.instrument === 'piano');
  const accidentals = pianoAccidentals(song, view.transpose);
  const sheet = notation.sheet ? { key: pianoKey(song, view.transpose), names: notation.names } : null;
  const sections = song.sections.flatMap((section): ShownSection[] => {
    const lines = section.blocks.flatMap((block): ShownSection['lines'] => {
      if (block.type === 'lyric') return [showLine(block) ?? []].flat();
      if (block.type === 'tab') return tabs ? [{ id: block.id, tab: block }] : [];
      if (block.type === 'chart') return layers.chords ? [{ id: block.id, chart: nameChart(block, nameOf) }] : [];
      return piano ? [{ id: block.id, piano: movePiano(block, view.transpose), accidentals, sheet }] : [];
    });
    const label = layers.labels && section.label !== '' && (layers.lyrics || layers.chords || lines.length > 0) ? section.label : null;
    return label === null && lines.length === 0 ? [] : [{ id: section.id, label, lines }];
  });
  // A written bass note is for the other hand, and would make every keyboard longer.
  const together = close ? all.flatMap((chord) => close.get(chordKey(chord))?.slice(chord.bass ? 1 : 0) ?? []) : [];
  const pianoRange = together.length > 0 ? rangeOf(together) : undefined;
  return { key: transposer.key, sections, chords, pianoRange, tabsInOwnKey: tabs && view.transpose % 12 !== 0 && partsOf(song).tabs };
}

/** What stands together: a line of words, neighbouring lines of a tab typed as text, a real tab, piano notes, or a chord chart. */
export type ShownItem =
  | { id: string; kind: 'words'; line: ShownLine }
  | { id: string; kind: 'typed'; lines: ShownLine[] }
  | (ShownTab & { kind: 'tab' })
  | (ShownPiano & { kind: 'piano' })
  | (ShownChart & { kind: 'chart' });

export function shownItems(lines: ShownSection['lines']): ShownItem[] {
  const items: ShownItem[] = [];
  for (const line of lines) {
    const last = items.at(-1);
    if ('tab' in line) items.push({ kind: 'tab', ...line });
    else if ('piano' in line) items.push({ kind: 'piano', ...line });
    else if ('chart' in line) items.push({ kind: 'chart', ...line });
    else if (line.chords.length > 0 || !isTabLine(line.text)) items.push({ id: line.id, kind: 'words', line });
    else if (last?.kind === 'typed') last.lines.push(line);
    else items.push({ id: line.id, kind: 'typed', lines: [line] });
  }
  return items;
}

/** The width of a letter in Android's and Windows' fixed-width fonts, compared with the text size. */
const FIXED_WIDTH = 0.602;

/** The text size for typed tabs: a little smaller than the words, and small enough for the longest line to fit. */
export function typedTabSize(sections: readonly ShownSection[], fontSize: number, width: number): number {
  const typed = sections.flatMap(({ lines }) => shownItems(lines).flatMap((item) => (item.kind === 'typed' ? item.lines : [])));
  const longest = Math.max(1, ...typed.map(({ text }) => countLetters(text)));
  return Math.floor(Math.min(fontSize * 0.9, width / (longest * FIXED_WIDTH)) * 100) / 100;
}

/** Why a song shows no lines, or null when it shows some. */
export function whyEmpty(song: SongDoc, { sections }: ShownSong, { layers, instrument }: Pick<SongViewPrefs, 'layers' | 'instrument'>): string | null {
  if (sections.some(({ lines }) => lines.length > 0)) return null;
  const blocks = song.sections.flatMap((section) => section.blocks);
  if (blocks.length === 0) return song.meta.kind === 'lyrics' ? 'This song has no words yet.' : 'This song has no notes yet.';
  const parts = partsOf(song);
  if (instrument === 'piano' && layers.tabs && parts.tabs) return 'The guitar tabs of this song are shown when you choose Guitar.';
  if (instrument === 'guitar' && layers.piano && parts.piano) return 'The piano notes of this song are shown when you choose Piano.';
  return 'Everything in this song is hidden. Open Display to show it again.';
}
