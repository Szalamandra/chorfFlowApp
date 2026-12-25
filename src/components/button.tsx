import { Pressable, Text } from 'react-native';

import { themed } from '@/theme';

type Props = {
  label: string;
  /** Read aloud instead of the label, for labels such as "+½". */
  hint?: string;
  kind?: 'plain' | 'main' | 'danger';
  disabled?: boolean;
  onPress: () => void;
};

export function Button({ label, hint, kind = 'plain', disabled = false, onPress }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, kind === 'main' && styles.main, (pressed || disabled) && styles.faded]}>
      <Text style={[styles.label, kind === 'main' && styles.mainLabel, kind === 'danger' && styles.dangerLabel]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  button: { minWidth: 52, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
  main: { backgroundColor: c.accent },
  faded: { opacity: 0.55 },
  label: { color: c.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  mainLabel: { color: c.onAccent },
  dangerLabel: { color: c.danger },
}));
