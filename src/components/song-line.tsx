import { Text, View } from 'react-native';

import { CHORD_SCALE, estimateWidth, layoutLine, type PlacedChord, type Segment } from '@/music/layout';
import { themed } from '@/theme';

type Props = { text: string; chords: readonly PlacedChord[]; fontSize: number };

// A normal space at the end of a text element would lose its width.
// Empty text would have no height, so a chord without a letter would sit too low.
const keepSpaces = (text: string) => text.replace(/ /g, '\u00A0') || '\u200B';

/** One lyric line with its chords above it. Long lines wrap, and each chord stays on its letter. */
export function SongLine({ text, chords, fontSize }: Props) {
  const styles = useStyles();
  const hasChords = chords.length > 0;
  // A line with only chords, such as an intro, needs no empty row for the words.
  const hasWords = text.trim() !== '' || !hasChords;
  return (
    <View style={[styles.line, { paddingRight: fontSize }]}>
      {layoutLine(text, chords).map((word, w) => (
        <View key={w} style={styles.word}>
          {word.map((segment, s) => (
            <SongSegment key={s} segment={segment} fontSize={fontSize} showChord={hasChords} showWords={hasWords} />
          ))}
        </View>
      ))}
    </View>
  );
}

type SegmentProps = { segment: Segment; fontSize: number; showChord: boolean; showWords: boolean };

function SongSegment({ segment, fontSize, showChord, showWords }: SegmentProps) {
  const styles = useStyles();
  const chordSize = fontSize * CHORD_SCALE;
  const chordStyle = [styles.chord, { fontSize: chordSize, lineHeight: chordSize * 1.35 }];
  return (
    <View>
      {showChord && (
        <View style={{ height: chordSize * 1.35 }}>
          {segment.chord !== null && (
            // An overhanging chord is taken out of the layout, so it doesn't push the next letters away.
            <View
              style={segment.overhang && { position: 'absolute', width: estimateWidth(segment.chord) * chordSize * 1.5 + chordSize }}>
              <Text numberOfLines={1} style={chordStyle}>{`${segment.chord}\u00A0`}</Text>
            </View>
          )}
        </View>
      )}
      {showWords && (
        <View style={styles.lyricRow}>
          <Text style={[styles.lyric, { fontSize, lineHeight: fontSize * 1.35 }]}>{keepSpaces(segment.text)}</Text>
          {segment.joins && (
            // Fills whatever space the chord above needs, and disappears when there is none.
            <View style={styles.gap}>
              <View style={[styles.hyphen, { height: Math.max(1, fontSize / 14) }]} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' },
  // A word wider than the screen may break between its own segments.
  word: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '100%', alignItems: 'flex-end' },
  lyricRow: { flexDirection: 'row', alignItems: 'center' },
  gap: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', overflow: 'hidden' },
  // Positioned on its own, so the line never takes up space itself.
  hyphen: { position: 'absolute', left: 2, right: 2, backgroundColor: c.gap },
  chord: { color: c.accent, fontWeight: '700' },
  lyric: { color: c.text },
}));
