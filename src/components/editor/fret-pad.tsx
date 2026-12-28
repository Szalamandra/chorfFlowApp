import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { FixedText } from '@/components/fixed-text';
import { themed } from '@/theme';

const LOW = Array.from({ length: 13 }, (_, fret) => fret);
const HIGH = Array.from({ length: 12 }, (_, i) => i + 13);

type Props = { fret: number | null; disabled: boolean; onFret: (fret: number) => void };

/** The numbers for a tab. The higher frets are on a second page. */
export function FretPad({ fret, disabled, onFret }: Props) {
  const styles = useStyles();
  const [high, setHigh] = useState(false);
  const elsewhere = fret !== null && fret > 12 !== high;
  return (
    <View style={styles.pad}>
      {(high ? HIGH : LOW).map((number) => (
        <Pressable
          key={number}
          accessibilityRole="button"
          accessibilityLabel={`Fret ${number}`}
          accessibilityState={{ selected: number === fret, disabled }}
          disabled={disabled}
          onPress={() => onFret(number)}
          style={({ pressed }) => [styles.key, number === fret && styles.chosen, pressed && styles.pressed, disabled && styles.disabled]}>
          <FixedText style={[styles.number, number === fret && styles.gold]}>{number}</FixedText>
        </Pressable>
      ))}
      {/* Keeps the last key in its place. */}
      {high && <View style={[styles.key, styles.empty]} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={high ? 'Frets 0 to 12' : 'Frets 13 to 24'}
        onPress={() => setHigh(!high)}
        style={({ pressed }) => [styles.key, styles.more, elsewhere && styles.chosen, pressed && styles.pressed]}>
        <FixedText maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.moreLabel, elsewhere && styles.gold]}>{high ? '0–12' : '13–24'}</FixedText>
      </Pressable>
    </View>
  );
}

const useStyles = themed((c) => ({
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  // Seven in a row.
  key: { flexGrow: 1, flexBasis: '12.5%', height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.border },
  empty: { opacity: 0 },
  more: { backgroundColor: c.surface },
  chosen: { borderColor: c.accentText },
  pressed: { backgroundColor: c.border },
  disabled: { opacity: 0.45 },
  number: { color: c.text, fontSize: 20, fontWeight: '600' },
  moreLabel: { color: c.textSecondary, fontSize: 14, fontWeight: '600' },
  gold: { color: c.accentText },
}));
