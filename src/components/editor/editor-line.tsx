import { memo, type ComponentRef, type RefObject } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatChord, type ChordNaming } from '@/music/chord';
import { countLetters } from '@/music/graphemes';
import { transposeChord, type Accidentals } from '@/music/transpose';
import type { LyricLine } from '@/song/schema';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

import { SongLine, type Place } from '../song-line';

/** For everything of the song on the edit page. */
export const FONT_SIZE = 20;

/** How chords are written on the screen. */
export type ChordStyle = { shift: number; accidentals: Accidentals; naming: ChordNaming };

type Props = ChordStyle & {
  line: LyricLine;
  /** Makes room for chords on every word, with a button for one after the last word. */
  placing: boolean;
  chosen: boolean;
  /** The copied chords are only roughly in place. */
  check: boolean;
  onChecked: (line: LyricLine) => void;
  onPlace: (line: LyricLine, place: Place) => void;
  ref?: RefObject<ComponentRef<typeof View> | null> | undefined;
};

/** One line in the editor. Remembered, so that typing in a long song only draws the changed line. */
export const EditorLine = memo(function EditorLine({ line, shift, accidentals, naming, placing, chosen, check, onChecked, onPlace, ref }: Props) {
  const styles = useStyles();
  const fontSize = FONT_SIZE * useTextScale();
  const chords = line.chords.map(({ at, chord }) => ({ at, name: formatChord(transposeChord(chord, shift, accidentals), naming) }));
  const end = () => onPlace(line, { at: countLetters(line.text), chord: null });
  return (
    <View ref={ref} style={[styles.line, chosen && styles.chosen]}>
      {/* Beside the words, a tap counts as one at the end of the line. */}
      <Pressable accessible={false} disabled={placing} style={styles.words} onPress={end}>
        {check && (
          <View style={styles.check}>
            <Text style={styles.checkText}>Check where these chords stand.</Text>
            <Pressable accessibilityRole="button" style={styles.done} onPress={() => onChecked(line)}>
              <Text style={styles.doneLabel}>They are right</Text>
            </Pressable>
          </View>
        )}
        <SongLine text={line.text} chords={chords} fontSize={fontSize} roomForChords={placing} onPlace={(place) => onPlace(line, place)} />
      </Pressable>
      {placing && (
        <Pressable accessibilityRole="button" accessibilityLabel="Add a chord at the end of the line" style={styles.plus} onPress={end}>
          <Text style={styles.plusLabel}>+</Text>
        </Pressable>
      )}
    </View>
  );
});

const useStyles = themed((c) => ({
  // Easy to tap, also without chords. Reaches a little past the words, so the highlight doesn't touch them.
  line: { flexDirection: 'row', alignItems: 'flex-end', minHeight: 40, borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8 },
  chosen: { backgroundColor: c.surfaceRaised },
  words: { flex: 1, alignSelf: 'stretch', justifyContent: 'flex-end' },
  plus: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'flex-end' },
  plusLabel: { color: c.textSecondary, fontSize: 24, lineHeight: 30 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, borderLeftWidth: 3, borderLeftColor: c.accent, paddingLeft: 10, marginTop: 6 },
  checkText: { flexShrink: 1, color: c.textSecondary, fontSize: 14 },
  done: { minHeight: 48, justifyContent: 'center' },
  doneLabel: { color: c.accentText, fontSize: 15, fontWeight: '600' },
}));
