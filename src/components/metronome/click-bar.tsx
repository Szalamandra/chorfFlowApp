import { Pressable, View } from 'react-native';

import type { Speed } from '@/metronome/beats';
import { themed } from '@/theme';

import { FixedText } from '../fixed-text';
import { BeatLights } from './beat-lights';
import type { Metronome } from './use-metronome';

type Props = {
  lights: Metronome['lights'];
  speed: Speed;
  light: boolean;
  /** The text follows taps, which are never quite as even as a metronome. */
  drifts: boolean;
  /** Below each other, for the side of the screen. */
  aside: boolean;
  onPress: () => void;
};

/** The beats and the BPM that is heard, while the metronome is on in practice mode. */
export function ClickBar({ lights, speed: { bpm, timeSignature, pace = 1 }, light, drifts, aside, onPress }: Props) {
  const styles = useStyles();
  const heard = Math.round(bpm / pace);
  return (
    <View style={[styles.bar, aside && styles.aside]}>
      {light && <BeatLights lights={lights} beats={timeSignature.beats} size={18} width={170} />}
      <Pressable accessibilityRole="button" accessibilityLabel={`Metronome, ${heard} BPM`} onPress={onPress} style={styles.speed}>
        <FixedText style={styles.label}>{`${heard} BPM`}</FixedText>
      </Pressable>
      {drifts && <FixedText style={[styles.note, !aside && styles.noteBeside]}>Can drift from the text</FixedText>}
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 8 },
  aside: { flexDirection: 'column', gap: 4, paddingLeft: 0, paddingRight: 0 },
  speed: { minHeight: 48, paddingHorizontal: 8, justifyContent: 'center' },
  label: { color: c.accentText, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { color: c.textSecondary, fontSize: 13 },
  noteBeside: { flex: 1 },
}));
