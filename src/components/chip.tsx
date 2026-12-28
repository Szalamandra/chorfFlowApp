import { Pressable } from 'react-native';

import { themed } from '@/theme';

import { FixedText } from './fixed-text';

type Props = { label: string; hint?: string; chosen?: boolean; gold?: boolean; disabled?: boolean; onPress: () => void };

/** A small button for choosing one of many short things, such as a letter or a chord. */
export function Chip({ label, hint, chosen = false, gold = false, disabled = false, onPress }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, chosen && styles.chosen, pressed && styles.pressed, disabled && styles.disabled]}>
      <FixedText style={[styles.label, (gold || chosen) && styles.gold]}>{label}</FixedText>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  chip: { minWidth: 48, minHeight: 48, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  chosen: { borderColor: c.accentText },
  pressed: { backgroundColor: c.border },
  disabled: { opacity: 0.5 },
  label: { color: c.text, fontSize: 17 },
  gold: { color: c.accentText, fontWeight: '600' },
}));
