import { Pressable, Text } from 'react-native';

import { themed, useColors } from '@/theme';

import { FixedText } from './fixed-text';
import { Icon, type IconName } from './icon';

type Props = {
  label: string;
  /** Read aloud instead of the label, for labels such as "+½". */
  hint?: string;
  icon?: IconName;
  kind?: 'plain' | 'main' | 'danger';
  disabled?: boolean;
  /** Narrower, for a row of several short buttons. */
  small?: boolean;
  onPress: () => void;
};

export function Button({ label, hint, icon, kind = 'plain', disabled = false, small = false, onPress }: Props) {
  const styles = useStyles();
  const { glow, onAccent, text } = useColors();
  // A row of short buttons has no room for much larger text.
  const Label = small ? FixedText : Text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[kind],
        kind === 'main' && !disabled && { boxShadow: `0 0 20px ${glow}` },
        small && styles.small,
        pressed && (kind === 'main' ? styles.mainPressed : styles.pressed),
        disabled && styles.disabled,
      ]}>
      {icon && <Icon name={icon} size={22} color={kind === 'main' ? onAccent : text} />}
      <Label style={[styles.label, kind === 'main' && styles.mainLabel, kind === 'danger' && styles.dangerLabel]}>{label}</Label>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  button: { minWidth: 52, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  small: { minWidth: 48, minHeight: 48, paddingHorizontal: 6 },
  plain: { backgroundColor: c.surfaceRaised, borderColor: c.border },
  main: { backgroundColor: c.accent, borderColor: c.accent },
  danger: { backgroundColor: c.background, borderColor: c.error },
  pressed: { backgroundColor: c.border },
  mainPressed: { backgroundColor: c.accentPressed, borderColor: c.accentPressed },
  disabled: { opacity: 0.5 },
  label: { color: c.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  mainLabel: { color: c.onAccent },
  dangerLabel: { color: c.error },
}));
