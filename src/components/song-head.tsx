import { Pressable, Text, View } from 'react-native';

import type { ChordNaming } from '@/music/chord';
import type { PianoRange } from '@/music/diagrams';
import type { Instrument, SongViewPrefs } from '@/settings/prefs';
import type { Chord, SongDoc } from '@/song/schema';
import { lowestToTell, songFacts, type ShownChord, type ShownSong } from '@/song/shown';
import { themed } from '@/theme';

import { GuitarDiagram, PianoDiagram } from './chord-diagram';
import { Note } from './note';

type Props = {
  song: SongDoc;
  view: Pick<SongViewPrefs, 'layers' | 'instrument'>;
  shown: ShownSong;
  naming: ChordNaming;
  /** For a page that already has the title at its top. */
  hideTitle?: boolean;
  /** Gets the chord as it is stored. */
  onChord?: (chord: Chord) => void;
};

/** What stands above the words: the title, the details and the chord diagrams. */
export function SongHead({ song, view, shown: { chords, pianoRange }, naming, hideTitle = false, onChord }: Props) {
  const styles = useStyles();
  const { layers, instrument } = view;
  const { title, artist } = song.meta;

  return (
    <View style={styles.all}>
      {(!hideTitle || layers.details) && (
        <View style={styles.head}>
          {!hideTitle && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
          {layers.details && artist && <Text style={styles.artist}>{artist}</Text>}
          {layers.details && <Note>{songFacts(song.meta, instrument).join(', ')}</Note>}
        </View>
      )}
      {layers.diagrams && chords.size > 0 && (
        <View style={styles.diagrams}>
          {[...chords].map(([key, chord]) => (
            <ChordCard key={key} chord={chord} range={pianoRange} instrument={instrument} naming={naming} onPress={onChord && (() => onChord(chord.stored))} />
          ))}
        </View>
      )}
    </View>
  );
}

type CardProps = { chord: ShownChord; range: PianoRange | undefined; instrument: Instrument; naming: ChordNaming; onPress?: () => void };

/** A small diagram. Tapping it opens the large one. */
function ChordCard({ chord, range, instrument, naming, onPress }: CardProps) {
  const styles = useStyles();
  const { name } = chord;
  const { guitar, piano } = chord.voicing();
  const shape = guitar?.shapes[guitar.index];
  const lowest = lowestToTell(chord, naming);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Diagram of ${name}`} disabled={!onPress} onPress={onPress} style={styles.card}>
      <Text style={styles.cardName}>{name}</Text>
      {shape && <GuitarDiagram shape={shape} width={74} small />}
      {shape && lowest && <Text style={styles.missing}>{lowest}</Text>}
      {piano && <PianoDiagram keys={piano} naming={naming} keyWidth={range ? 10 : 12} range={range} small />}
      {!shape && !piano && <Text style={styles.missing}>{instrument === 'guitar' ? 'No checked shape' : 'Notes not known'}</Text>}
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
