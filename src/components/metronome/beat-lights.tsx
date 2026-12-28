import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { LitBeat } from '@/metronome/player';
import { themed } from '@/theme';

/** A beat flashes, and then keeps this much of its light until the next one. */
const REST = 0.45;
const FADE_MS = 130;

type Props = {
  lights: SharedValue<LitBeat[]>;
  /** The beats of a bar while nothing runs. */
  beats: number;
  /** The width of a dot. Many of them get smaller to fit. */
  size: number;
  width: number;
};

/** A dot for each beat of the bar. They light up on the thread that draws, so that a busy app doesn't delay them. */
export function BeatLights({ lights, beats, size, width }: Props) {
  const styles = useStyles();
  const [playing, setPlaying] = useState(0);
  const current = useSharedValue(-1);
  const glow = useSharedValue(0);
  const count = useSharedValue(0);
  useFrameCallback(() => {
    const now = Date.now();
    let lit: LitBeat | undefined;
    for (const beat of lights.get()) if (beat.at <= now) lit = beat;
    current.set(lit ? lit.beat : -1);
    glow.set(lit ? REST + (1 - REST) * Math.exp((lit.at - now) / FADE_MS) : 0);
    count.set((lit ?? lights.get()[0])?.of ?? 0);
  });
  useAnimatedReaction(
    () => count.get(),
    (now, before) => {
      if (now !== before) scheduleOnRN(setPlaying, now);
    },
  );
  const shown = playing || beats;
  const dot = Math.min(size, width / (shown * 1.7));
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.row, { gap: dot * 0.7, height: size }]}>
      {Array.from({ length: shown }, (_, i) => (
        <Dot key={i} index={i} size={dot} current={current} glow={glow} />
      ))}
    </View>
  );
}

function Dot({ index, size, current, glow }: { index: number; size: number; current: SharedValue<number>; glow: SharedValue<number> }) {
  const styles = useStyles();
  const light = useAnimatedStyle(() => ({ opacity: current.get() === index ? glow.get() : 0 }));
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View testID="beat" style={[styles.dot, shape, index === 0 && styles.first]}>
      <Animated.View style={[styles.light, { borderRadius: size / 2 }, light]} />
    </View>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { backgroundColor: c.border },
  // The first beat keeps a ring, so that the start of the bar can be seen without its light.
  first: { borderWidth: 1.5, borderColor: c.accentText },
  light: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.accentText },
}));
