import { useState } from 'react';
import { Text, View } from 'react-native';

import { addTap, MAX_BPM, MIN_BPM, stepBpm, tappedBpm } from '@/metronome/beats';
import { themed } from '@/theme';

import { Button } from '../button';
import { FixedText } from '../fixed-text';
import { TapButton } from '../tap-button';

type Props = {
  /** Null while nobody has said how fast the song is. */
  bpm: number | null;
  onChange: (bpm: number) => void;
  /** Called with every tap, before its speed is known. */
  onTap: () => void;
};

/** Finds a BPM by tapping it, or in steps. */
export function SpeedChooser({ bpm, onChange, onTap }: Props) {
  const styles = useStyles();
  const [taps, setTaps] = useState<number[]>([]);
  const tap = (at: number) => {
    onTap();
    const next = addTap(taps, at);
    setTaps(next);
    const found = tappedBpm(next);
    if (found !== null) onChange(found);
  };
  const step = (by: number) => {
    setTaps([]);
    if (bpm !== null) onChange(stepBpm(bpm, by));
  };
  const button = (by: number) => (
    <Button
      small
      label={by < 0 ? `−${-by}` : `+${by}`}
      hint={`${Math.abs(by)} BPM ${by < 0 ? 'slower' : 'faster'}`}
      disabled={bpm === null || (by < 0 ? bpm <= MIN_BPM : bpm >= MAX_BPM)}
      onPress={() => step(by)}
    />
  );
  return (
    <View style={styles.chooser}>
      <View style={styles.row}>
        {button(-5)}
        {button(-1)}
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={bpm === null ? 'No BPM yet' : `${bpm} BPM`} style={styles.speed}>
          {/* Large enough already, and three digits have to fit between the buttons. */}
          <Text allowFontScaling={false} numberOfLines={1} style={styles.number}>{bpm ?? '–'}</Text>
          <FixedText style={styles.unit}>BPM</FixedText>
        </View>
        {button(1)}
        {button(5)}
      </View>
      <TapButton quiet label={taps.length > 0 && taps.length < 3 ? 'Keep tapping' : 'Tap in time'} onTap={tap} />
    </View>
  );
}

const useStyles = themed((c) => ({
  chooser: { gap: 16, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  speed: { width: 98, alignItems: 'center' },
  number: { color: c.text, fontSize: 52, lineHeight: 60, fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { color: c.textSecondary, fontSize: 15 },
}));
