import { Pressable, Text, View } from 'react-native';

import type { ChordNaming } from '@/music/chord';
import { chordNotes } from '@/music/chord-notes';
import { guitarShapes } from '@/music/guitar-shapes';
import type { Instrument, SongViewPrefs } from '@/settings/prefs';
import type { Chord, SongDoc } from '@/song/schema';
import type { ShownSong } from '@/song/shown';
import { themed } from '@/theme';

import { GuitarDiagram, PianoDiagram } from './chord-diagram';
import { Note } from './note';

type Props = {
  song: SongDoc;
  view: Pick<SongViewPrefs, 'layers' | 'instrument'>;
  chords: ShownSong['chords'];
  naming: ChordNaming;
  /** For a page that already has the title at its top. */
  hideTitle?: boolean;
  /** Gets the chord as it is stored. */
  onChord?: (chord: Chord) => void;
};

/** What stands above the words: the title, the details and the chord diagrams. */
export function SongHead({ song, view, chords, naming, hideTitle = false, onChord }: Props) {
  const styles = useStyles();
  const { layers, instrument } = view;
  const { title, artist, bpm, timeSignature, capo } = song.meta;
  const facts = [
    bpm && `${bpm} BPM`,
    `${timeSignature.beats}/${timeSignature.unit}`,
    capo > 0 && (instrument === 'guitar' ? `capo ${capo}` : `as it sounds with a guitar on capo ${capo}`),
  ].filter(Boolean);

  return (
    <View style={styles.all}>
      {(!hideTitle || layers.details) && (
        <View style={styles.head}>
          {!hideTitle && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
          {layers.details && artist && <Text style={styles.artist}>{artist}</Text>}
          {layers.details && <Note>{facts.join(', ')}</Note>}
        </View>
      )}
      {layers.diagrams && chords.size > 0 && (
        <View style={styles.diagrams}>
          {[...chords].map(([name, chord]) => (
            <ChordCard key={name} name={name} chord={chord.shown} instrument={instrument} naming={naming} onPress={onChord && (() => onChord(chord.stored))} />
          ))}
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
  all: { gap: 24 },
  head: { gap: 4 },
  title: { color: c.text, fontSize: 26, lineHeight: 33, fontWeight: '700' },
  artist: { color: c.text, fontSize: 17 },
  diagrams: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { minWidth: 84, alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  cardName: { color: c.accentText, fontSize: 16, fontWeight: '700' },
  missing: { color: c.textSecondary, fontSize: 13, width: 72, textAlign: 'center' },
}));
