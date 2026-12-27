// The lines a song shows with its view settings. See "What a song shows" in PLAN.md.
import { formatChord, type ChordNaming } from '@/music/chord';
import type { PlacedChord } from '@/music/layout';
import { createTransposer } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';

import type { Chord, LyricLine, SongDoc } from './schema';
import { shownShift } from './view';

export type ShownLine = { id: string; text: string; chords: PlacedChord[] };
/** `label` is null when it is hidden or empty. */
export type ShownSection = { id: string; label: string | null; lines: ShownLine[] };
/** `stored` is the chord in the song, and `shown` is the one on the screen. */
export type ShownChord = { stored: Chord; shown: Chord };

export type ShownSong = {
  /** The key on the screen, if the song has one. */
  key: string | undefined;
  sections: ShownSection[];
  /** Every chord once, by its name on the screen. Marks such as "N.C." have nothing to open. */
  chords: Map<string, ShownChord>;
};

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

  const sections = song.sections.flatMap((section): ShownSection[] => {
    const lines = section.blocks.flatMap((block) => (block.type === 'lyric' ? (showLine(block) ?? []) : []));
    const label = layers.labels && section.label !== '' && (layers.lyrics || layers.chords) ? section.label : null;
    return label === null && lines.length === 0 ? [] : [{ id: section.id, label, lines }];
  });
  return { key: transposer.key, sections, chords };
}
