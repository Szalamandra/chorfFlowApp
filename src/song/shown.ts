// The lines a song shows with its view settings. See "What a song shows" in PLAN.md.
import { formatChord, type ChordNaming } from '@/music/chord';
import { countLetters } from '@/music/graphemes';
import type { PlacedChord } from '@/music/layout';
import { createTransposer } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';

import { isTabLine } from './import-text';
import type { Chord, LyricLine, SongDoc, TabBlock } from './schema';
import { hasTab, shownShift } from './view';

export type ShownLine = { id: string; text: string; chords: PlacedChord[] };
export type ShownTab = { id: string; tab: TabBlock };
/** `label` is null when it is hidden or empty. */
export type ShownSection = { id: string; label: string | null; lines: (ShownLine | ShownTab)[] };
/** `stored` is the chord in the song, and `shown` is the one on the screen. */
export type ShownChord = { stored: Chord; shown: Chord };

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

export function showSong(song: SongDoc, view: Pick<SongViewPrefs, 'layers' | 'transpose' | 'instrument'>, naming: ChordNaming): ShownSong {
  const { layers } = view;
  const transposer = createTransposer(song, shownShift(song.meta.capo, view));
  const nameOf = (chord: Chord) => formatChord(transposer.chord(chord), naming);

  const chords = new Map<string, ShownChord>();
  for (const { blocks } of song.sections)
    for (const block of blocks)
      if (block.type === 'lyric')
        for (const { chord } of block.chords)
          if ('root' in chord && !chords.has(nameOf(chord))) chords.set(nameOf(chord), { stored: chord, shown: transposer.chord(chord) });

  const showLine = (line: LyricLine): ShownLine | null => {
    const text = layers.lyrics ? line.text : '';
    const marks = layers.chords ? line.chords.map(({ at, chord }) => ({ at, name: nameOf(chord) })) : [];
    // Without its chords, or without its words, a line can be empty.
    if (marks.length === 0 && (!layers.lyrics || line.chords.length > 0) && text.trim() === '') return null;
    return { id: line.id, text, chords: marks };
  };

  // Tabs are for guitarists.
  const tabs = layers.tabs && view.instrument === 'guitar';
  const sections = song.sections.flatMap((section): ShownSection[] => {
    const lines = section.blocks.flatMap((block): (ShownLine | ShownTab)[] => {
      if (block.type === 'lyric') return [showLine(block) ?? []].flat();
      return block.type === 'tab' && tabs ? [{ id: block.id, tab: block }] : [];
    });
    const label = layers.labels && section.label !== '' && (layers.lyrics || layers.chords || lines.length > 0) ? section.label : null;
    return label === null && lines.length === 0 ? [] : [{ id: section.id, label, lines }];
  });
  return { key: transposer.key, sections, chords, tabsInOwnKey: tabs && view.transpose % 12 !== 0 && hasTab(song) };
}

/** What stands together: a line of words, neighbouring lines of a tab typed as text, or a real tab. */
export type ShownItem = { id: string; kind: 'words'; line: ShownLine } | { id: string; kind: 'typed'; lines: ShownLine[] } | { id: string; kind: 'tab'; tab: TabBlock };

export function shownItems(lines: ShownSection['lines']): ShownItem[] {
  const items: ShownItem[] = [];
  for (const line of lines) {
    const last = items.at(-1);
    if ('tab' in line) items.push({ id: line.id, kind: 'tab', tab: line.tab });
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
  if (instrument === 'piano' && layers.tabs && hasTab(song)) return 'The guitar tabs of this song are shown when you choose Guitar.';
  return 'Everything in this song is hidden. Open Display to show it again.';
}
