import { Switch, Text, View } from 'react-native';

import { themed, useColors } from '@/theme';

import { Button } from './button';

// The browser version reads the colour of a switched-on knob from a prop that React Native does not know.
const browserKnob = (activeThumbColor: string) => ({ activeThumbColor }) as object;

/** Something that can be on or off. */
export function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.accent }}
        {...browserKnob(colors.text)}
        thumbColor={value ? colors.text : colors.textSecondary}
      />
    </View>
  );
}

/** Steps through text sizes, given from small to large. */
export function TextSizeRow({ sizes, value, onChange }: { sizes: readonly number[]; value: number; onChange: (size: number) => void }) {
  const styles = useStyles();
  const larger = sizes.find((size) => size > value);
  const smaller = sizes.findLast((size) => size < value);
  return (
    <View style={styles.row}>
      <Text style={styles.label}>Text size</Text>
      <Button label="A−" hint="Smaller text" disabled={!smaller} onPress={() => smaller && onChange(smaller)} />
      <Text style={styles.value}>{value}</Text>
      <Button label="A+" hint="Larger text" disabled={!larger} onPress={() => larger && onChange(larger)} />
    </View>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 6 },
  label: { flex: 1, color: c.text, fontSize: 17 },
  value: { color: c.text, fontSize: 17, minWidth: 32, textAlign: 'center' },
}));
