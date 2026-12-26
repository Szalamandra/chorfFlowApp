import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { formatChord, type ChordNaming } from '@/music/chord';
import { chordNotes } from '@/music/chord-notes';
import { guitarShapes } from '@/music/guitar-shapes';
import { createTransposer } from '@/music/transpose';
import type { Instrument, SongViewPrefs } from '@/settings/prefs';
import type { Chord, LyricLine, SongDoc } from '@/song/schema';
import { shownShift } from '@/song/view';
import { themed } from '@/theme';

import { GuitarDiagram, PianoDiagram } from './chord-diagram';
import { Note } from './note';
import { SongLine } from './song-line';

type Props = {
  song: SongDoc;
  view: SongViewPrefs;
  naming: ChordNaming;
  /** Gets the chord as it is stored. */
  onChord?: (chord: Chord) => void;
  /** Makes whole lines tappable, instead of their chords. */
  onLine?: (line: LyricLine) => void;
  chosenLine?: string | null;
};

const isWebLink = (link: string) => /^https?:\/\//i.test(link);

/** A song as its view settings ask for it. The song itself never changes here. */
export function SongView({ song, view, naming, onChord, onLine, chosenLine }: Props) {
  const styles = useStyles();
  const [problem, setProblem] = useState<string | null>(null);
  const { layers, instrument, fontSize } = view;
  const { title, artist, bpm, timeSignature, capo, links, notes } = song.meta;
  const shown = createTransposer(song, shownShift(capo, view));
  const nameOf = (chord: Chord) => formatChord(shown.chord(chord), naming);

  // Every chord once, by the name on the screen. Marks such as "N.C." have nothing to open.
  const chords = new Map<string, Chord>();
  for (const { blocks } of song.sections)
    for (const block of blocks)
      if (block.type === 'lyric')
        for (const { chord } of block.chords) if ('root' in chord && !chords.has(nameOf(chord))) chords.set(nameOf(chord), chord);

  const facts = [
    bpm && `${bpm} BPM`,
    `${timeSignature.beats}/${timeSignature.unit}`,
    capo > 0 && (instrument === 'guitar' ? `capo ${capo}` : `as it sounds with a guitar on capo ${capo}`),
  ].filter(Boolean);

  const renderLine = (line: LyricLine) => {
    const text = layers.lyrics ? line.text : '';
    const marks = layers.chords ? line.chords.map(({ at, chord }) => ({ at, name: nameOf(chord) })) : [];
    // Without its chords, or without its words, a line can be empty.
    if (marks.length === 0 && (!layers.lyrics || line.chords.length > 0) && text.trim() === '') return null;
    const content = (
      <SongLine
        text={text}
        chords={marks}
        fontSize={fontSize}
        onChord={onChord && !onLine ? (name) => { const chord = chords.get(name); if (chord) onChord(chord); } : undefined}
        tappable={chords}
      />
    );
    if (!onLine) return <View key={line.id}>{content}</View>;
    return (
      <Pressable key={line.id} onPress={() => onLine(line)} style={line.id === chosenLine && styles.chosen}>
        {content}
      </Pressable>
    );
  };

  return (
    <View style={styles.song}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {layers.details && artist && <Text style={styles.artist}>{artist}</Text>}
        {layers.details && <Note>{facts.join(', ')}</Note>}
      </View>

      {layers.diagrams && chords.size > 0 && (
        <View style={styles.diagrams}>
          {[...chords].map(([name, chord]) => (
            <ChordCard key={name} name={name} chord={shown.chord(chord)} instrument={instrument} naming={naming} onPress={onChord && (() => onChord(chord))} />
          ))}
        </View>
      )}

      {song.sections.map((section) => {
        const lines = section.blocks.map((block) => (block.type === 'lyric' ? renderLine(block) : null)).filter(Boolean);
        const label = layers.labels && section.label !== '' && (layers.lyrics || layers.chords);
        if (!label && lines.length === 0) return null;
        return (
          <View key={section.id} style={styles.section}>
            {label && <Text style={styles.label}>{section.label}</Text>}
            {lines}
          </View>
        );
      })}
      {song.sections.length === 0 && <Note>This song has no words yet.</Note>}
      {!layers.lyrics && !layers.chords && !layers.diagrams && <Note>Lyrics and chords are hidden. Open Display to show them again.</Note>}

      {layers.details && (notes !== '' || links.length > 0) && (
        <View style={[styles.section, styles.about]}>
          <Text style={styles.label}>Notes and links</Text>
          {notes !== '' && <Text style={styles.notes}>{notes}</Text>}
          {links.map((link, i) =>
            isWebLink(link) ? (
              <Text key={i} accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(link).catch(() => setProblem(`This link could not be opened: ${link}`))}>
                {link}
              </Text>
            ) : (
              <Text key={i} style={styles.notes} selectable>{link}</Text>
            ),
          )}
          {problem && <Note kind="danger">{problem}</Note>}
        </View>
      )}
    </View>
  );
}

type CardProps = { name: string; chord: Chord; instrument: Instrument; naming: ChordNaming; onPress?: () => void };

/** A small diagram. Tapping it opens the large one. */
function ChordCard({ name, chord, instrument, naming, onPress }: CardProps) {
  const styles = useStyles();
  const known = instrument === 'piano' ? chordNotes(chord) : null;
  const shape = instrument === 'guitar' ? guitarShapes(chord)[0] : undefined;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Diagram of ${name}`} disabled={!onPress} onPress={onPress} style={styles.card}>
      <Text style={styles.cardName}>{name}</Text>
      {shape && <GuitarDiagram shape={shape} width={74} small />}
      {known && <PianoDiagram notes={known} naming={naming} keyWidth={12} small />}
      {!shape && !known && <Text style={styles.missing}>No checked shape</Text>}
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  song: { gap: 24 },
  head: { gap: 4 },
  title: { color: c.text, fontSize: 26, lineHeight: 33, fontWeight: '700' },
  artist: { color: c.text, fontSize: 17 },
  diagrams: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { minWidth: 84, alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  cardName: { color: c.accentText, fontSize: 16, fontWeight: '700' },
  missing: { color: c.textSecondary, fontSize: 13, width: 72, textAlign: 'center' },
  section: { gap: 8 },
  label: { color: c.textSecondary, fontSize: 15, fontWeight: '700' },
  chosen: { backgroundColor: c.surfaceRaised, borderRadius: 8 },
  about: { paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border },
  notes: { color: c.text, fontSize: 16, lineHeight: 24 },
  link: { color: c.accentText, fontSize: 16, paddingVertical: 12, textDecorationLine: 'underline' },
}));
