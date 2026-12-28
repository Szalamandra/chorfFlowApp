import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import { themed } from '@/theme';

/** What lights up in a line, besides the line itself. */
export type Lights = {
  /** The number of the line at the reading guide. */
  current: SharedValue<number>;
  /** The number of the bar in that line, or -1. */
  bar: SharedValue<number>;
  /** The ID of the chord, or null. */
  chord: SharedValue<string | null>;
};

/** Lies behind the current bar of a row. */
export function BarLight({ index, lights: { current, bar }, bars, top = 0 }: { index: number; lights: Lights; bars: readonly { x: number; width: number }[]; top?: number }) {
  const styles = useStyles();
  const place = useAnimatedStyle(() => {
    const now = current.get() === index ? bars[bar.get()] : undefined;
    return now ? { opacity: withTiming(1, { duration: 80 }), left: now.x, width: now.width } : { opacity: withTiming(0, { duration: 80 }) };
  });
  return <Animated.View pointerEvents="none" style={[styles.light, { top, bottom: 0 }, place]} />;
}

/** Lies behind the name of a chord, and shows while that chord is the current one. */
export function ChordLight({ id, chord, style }: { id: string; chord: SharedValue<string | null>; style: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  const shown = useAnimatedStyle(() => ({ opacity: withTiming(chord.get() === id ? 1 : 0, { duration: 80 }) }));
  return <Animated.View pointerEvents="none" style={[styles.light, styles.chord, style, shown]} />;
}

const useStyles = themed((c) => ({
  light: { position: 'absolute', borderRadius: 6, borderWidth: 1, borderColor: c.accentText, backgroundColor: c.surfaceRaised },
  chord: { borderWidth: 2, borderRadius: 8 },
}));
