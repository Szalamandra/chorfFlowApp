import { memo } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import type { ShownLine } from '@/song/shown';
import { themed, useColors } from '@/theme';
import { dimmedOpacity } from '@/theme/colors';

import { SongLine } from '../song-line';

type Props = {
  line: ShownLine;
  index: number;
  /** The number of the line at the reading guide. */
  current: SharedValue<number>;
  fontSize: number;
  /** The empty space above the line. */
  gap: number;
  onHeight: (id: string, event: LayoutChangeEvent) => void;
};

/** A line that lights up at the reading guide. Remembered, so that playing never draws the text again. */
export const PracticeLine = memo(function PracticeLine({ line, index, current, fontSize, gap, onHeight }: Props) {
  const styles = useStyles();
  const dimmed = dimmedOpacity(useColors());
  const text = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index ? 1 : dimmed, { duration: 250 }) }));
  const glow = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index ? 1 : 0, { duration: 250 }) }));
  return (
    <Animated.View style={{ marginTop: gap }} onLayout={(event) => onHeight(line.id, event)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.glow, glow]} />
      <Animated.View style={text}>
        <SongLine text={line.text} chords={line.chords} fontSize={fontSize} />
      </Animated.View>
    </Animated.View>
  );
});

const useStyles = themed((c) => ({
  // Reaches a little past the words on every side.
  glow: { top: -4, bottom: -4, left: -10, right: -4, borderRadius: 14, backgroundColor: c.lit, boxShadow: `0 0 22px ${c.glow}` },
}));
