import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { countLetters } from '@/music/graphemes';
import { CHORD_SCALE, estimateWidth, layoutLine, type PlacedChord, type Segment } from '@/music/layout';
import { themed } from '@/theme';

import { ChordLight, type Lights } from './practice/light';

/** A place in a line: a letter, and the chord on it, by its number in `chords`. */
export type Place = { at: number; chord: number | null };

type Props = {
  text: string;
  chords: readonly PlacedChord[];
  /** With the phone's text scale in it. */
  fontSize: number;
  /** Called with the key of a chord, or else its name, when it or the words under it are tapped. */
  onChord?: (key: string) => void;
  /** The keys that can be tapped. Marks such as "N.C." are left out. */
  tappable?: { has: (name: string) => boolean };
  /** Called with the place that was tapped, for editing. Used instead of `onChord`. */
  onPlace?: (place: Place) => void;
  /** Keeps the row for chords even where there are none, so every word is easy to tap. */
  roomForChords?: boolean;
  /** The chord that lights up in practice mode, and the IDs of the chords in the order of `chords`. */
  light?: { ids: readonly string[]; chord: Lights['chord'] } | undefined;
};

// A normal space at the end of a text element would lose its width.
// Empty text would have no height, so a chord without a letter would sit too low.
const keepSpaces = (text: string) => text.replace(/ /g, '\u00A0') || '\u200B';

/** One lyric line with its chords above it. Long lines wrap, and each chord stays on its letter. */
export function SongLine({ text, chords, fontSize, onChord, tappable, onPlace, roomForChords = false, light }: Props) {
  const styles = useStyles();
  const hasChords = chords.length > 0;
  // A line with only chords, such as an intro, needs no empty row for the words.
  const hasWords = text.trim() !== '' || !hasChords;
  const words = layoutLine(text, chords);
  // Where each segment starts, and which chord it has.
  const order = chords.map((_, i) => i).sort((a, b) => (chords[a]?.at ?? 0) - (chords[b]?.at ?? 0));
  const places: Place[] = [];
  let letter = 0;
  let chordCount = 0;
  for (const segment of words.flat()) {
    places.push({ at: letter, chord: segment.chord === null ? null : (order[chordCount++] ?? null) });
    letter += countLetters(segment.text);
  }
  // The chord that still sounds at each segment, so that the words after a chord belong to it.
  const sounding = places.reduce<(PlacedChord | null)[]>((all, { chord }) => [...all, (chord === null ? undefined : chords[chord]) ?? all.at(-1) ?? null], []);
  let index = 0;
  return (
    <View style={[styles.line, { paddingRight: fontSize }]}>
      {words.map((word, w) => (
        <View key={w} style={styles.word}>
          {word.map((segment, s) => {
            const chord = sounding[index];
            const key = chord?.key ?? chord?.name;
            const place = places[index++];
            const id = place?.chord == null ? undefined : light?.ids[place.chord];
            const lit = light && id !== undefined && <ChordLight id={id} chord={light.chord} style={styles.light} />;
            const content = <SongSegment key={s} segment={segment} fontSize={fontSize} showWords={hasWords} roomForChord={roomForChords} light={lit} />;
            if (onPlace && place)
              return (
                <Pressable
                  key={s}
                  style={styles.segment}
                  accessibilityRole="button"
                  accessibilityLabel={[segment.chord && `Chord ${segment.chord}`, segment.text.trim()].filter(Boolean).join(', ') || 'Empty line'}
                  onPress={() => onPlace(place)}>
                  {content}
                </Pressable>
              );
            if (!onChord || !chord || !key || !tappable?.has(key)) return content;
            const starts = segment.chord !== null;
            return (
              <Pressable
                key={s}
                style={styles.segment}
                accessible={starts}
                accessibilityRole={starts ? 'button' : undefined}
                accessibilityLabel={starts ? `Chord ${chord.name}, ${segment.text.trim() || 'no word'}` : undefined}
                onPress={() => onChord(key)}>
                {content}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

type SegmentProps = { segment: Segment; fontSize: number; showWords: boolean; roomForChord: boolean; light: ReactNode };

function SongSegment({ segment, fontSize, showWords, roomForChord, light }: SegmentProps) {
  const styles = useStyles();
  const chordSize = fontSize * CHORD_SCALE;
  const chordStyle = [styles.chord, { fontSize: chordSize, lineHeight: chordSize * 1.35 }];
  return (
    <View style={styles.segment}>
      {/* Segments line up at the bottom, so a wrapped row without any chord takes no empty space for them. */}
      {segment.chord !== null && (
        <View style={{ height: chordSize * 1.35 }}>
          {/* An overhanging chord is taken out of the layout, so it doesn't push the next letters away. */}
          <View
            style={segment.overhang && { position: 'absolute', width: estimateWidth(segment.chord) * chordSize * 1.5 + chordSize }}>
            {/* As wide as the name, so that the light fits it. */}
            <View style={styles.name}>
              {light}
              <Text allowFontScaling={false} numberOfLines={1} style={chordStyle}>{`${segment.chord}\u00A0`}</Text>
            </View>
          </View>
        </View>
      )}
      {segment.chord === null && roomForChord && <View style={{ height: chordSize * 1.35 }} />}
      {showWords && (
        <View style={styles.lyricRow}>
          <Text allowFontScaling={false} style={[styles.lyric, { fontSize, lineHeight: fontSize * 1.35 }]}>{keepSpaces(segment.text)}</Text>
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
  // A piece of a word that is wider than the screen on its own breaks anywhere.
  segment: { maxWidth: '100%' },
  lyricRow: { flexDirection: 'row', alignItems: 'center' },
  gap: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', overflow: 'hidden' },
  // Positioned on its own, so the line never takes up space itself.
  hyphen: { position: 'absolute', left: 1, right: 1, backgroundColor: c.textSecondary },
  name: { alignSelf: 'flex-start' },
  light: { top: 0, bottom: 0, left: -4, right: 0 },
  chord: { color: c.accentText, fontWeight: '600' },
  lyric: { color: c.text, flexShrink: 1, minWidth: 0 },
}));
