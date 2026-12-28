// The lines a song shows with its view settings. See "What a song shows" in PLAN.md.
import { formatChord, type ChordNaming } from '@/music/chord';
import { countLetters } from '@/music/graphemes';
import type { PlacedChord } from '@/music/layout';
import type { NamedChart } from '@/music/chart-layout';
import { createTransposer, movePiano, pianoAccidentals, type Accidentals } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';

import { chordsOf } from './chords-of';
import { isTabLine } from './import-text';
import type { ChartBlock, Chord, LyricLine, PianoBlock, SongDoc, TabBlock } from './schema';
import { partsOf, shownShift } from './view';

export type ShownLine = { id: string; text: string; chords: PlacedChord[] };
type ShownTab = { id: string; tab: TabBlock };
/** Piano notes in the key on the screen. */
export type ShownPiano = { id: string; piano: PianoBlock; accidentals: Accidentals };
type ShownChart = { id: string; chart: NamedChart };
/** `label` is null when it is hidden or empty. */
export type ShownSection = { id: string; label: string | null; lines: (ShownLine | ShownTab | ShownPiano | ShownChart)[] };
/** `stored` is the chord in the song, and `shown` is the one on the screen. */
type ShownChord = { stored: Chord; shown: Chord };

export type ShownSong = {
  /** The key on the screen, if the song has one. */
  key: string | undefined;
  sections: ShownSection[];
  /** Every chord once, by its name on the screen. Marks such as "N.C." have nothing to open. */
  chords: Map<string, ShownChord>;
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

/** A chart with the names of its chords on the screen. */
export const nameChart = ({ id, timeSignature, measures }: ChartBlock, nameOf: (chord: Chord) => string): NamedChart => ({
  id,
  timeSignature,
  measures: measures.map((bar) => ({ id: bar.id, chords: bar.chords.map(({ id: chordId, tick, chord }) => ({ id: chordId, tick, name: nameOf(chord) })) })),
});

export type SongParts = Pick<SongViewPrefs, 'layers' | 'transpose' | 'instrument'> & {
  /** Shows tabs and piano notes together, as in a full arrangement. */
  everyPart?: boolean;
};

export function showSong(song: SongDoc, view: SongParts, naming: ChordNaming): ShownSong {
  const { layers } = view;
  const transposer = createTransposer(song, shownShift(song.meta.capo, view));
  const nameOf = (chord: Chord) => formatChord(transposer.chord(chord), naming);

  const chords = new Map<string, ShownChord>();
  for (const chord of chordsOf(song))
    if ('root' in chord && !chords.has(nameOf(chord))) chords.set(nameOf(chord), { stored: chord, shown: transposer.chord(chord) });

  const showLine = (line: LyricLine): ShownLine | null => {
    const text = layers.lyrics ? line.text : '';
    const marks = layers.chords ? line.chords.map(({ at, chord }) => ({ at, name: nameOf(chord) })) : [];
    // Without its chords, or without its words, a line can be empty.
    if (marks.length === 0 && (!layers.lyrics || line.chords.length > 0) && text.trim() === '') return null;
    return { id: line.id, text, chords: marks };
  };

  // Tabs are for guitarists, and piano notes for pianists.
  const tabs = layers.tabs && (view.everyPart || view.instrument === 'guitar');
  const piano = layers.piano && (view.everyPart || view.instrument === 'piano');
  const accidentals = pianoAccidentals(song, view.transpose);
  const sections = song.sections.flatMap((section): ShownSection[] => {
    const lines = section.blocks.flatMap((block): ShownSection['lines'] => {
      if (block.type === 'lyric') return [showLine(block) ?? []].flat();
      if (block.type === 'tab') return tabs ? [{ id: block.id, tab: block }] : [];
      if (block.type === 'chart') return layers.chords ? [{ id: block.id, chart: nameChart(block, nameOf) }] : [];
      return piano ? [{ id: block.id, piano: movePiano(block, view.transpose), accidentals }] : [];
    });
    const label = layers.labels && section.label !== '' && (layers.lyrics || layers.chords || lines.length > 0) ? section.label : null;
    return label === null && lines.length === 0 ? [] : [{ id: section.id, label, lines }];
  });
  return { key: transposer.key, sections, chords, tabsInOwnKey: tabs && view.transpose % 12 !== 0 && partsOf(song).tabs };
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
