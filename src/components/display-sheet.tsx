import { Switch, Text, View } from 'react-native';

import type { Layers, SongViewPrefs } from '@/settings/prefs';
import { themed, useColors } from '@/theme';

import { Button } from './button';
import { Sheet } from './sheet';

const SIZES = [14, 16, 18, 20, 23, 26, 30, 34, 39, 44];
const LAYERS: [keyof Layers, string][] = [
  ['details', 'Song details'],
  ['labels', 'Section labels'],
  ['lyrics', 'Lyrics'],
  ['chords', 'Chords'],
  ['diagrams', 'Chord diagrams'],
];

// The browser version reads the colour of a switched-on knob from a prop that React Native does not know.
const browserKnob = (activeThumbColor: string) => ({ activeThumbColor }) as object;

type Props = { view: SongViewPrefs; onChange: (view: SongViewPrefs) => void; onClose: () => void };

/** Text size, and what a song shows. Hiding something never changes the song. */
export function DisplaySheet({ view, onChange, onClose }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { fontSize, layers } = view;
  const larger = SIZES.find((size) => size > fontSize);
  const smaller = SIZES.findLast((size) => size < fontSize);
  return (
    <Sheet title="Display" onClose={onClose}>
      <View style={styles.row}>
        <Text style={styles.label}>Text size</Text>
        <Button label="A−" hint="Smaller text" disabled={!smaller} onPress={() => smaller && onChange({ ...view, fontSize: smaller })} />
        <Text style={styles.value}>{fontSize}</Text>
        <Button label="A+" hint="Larger text" disabled={!larger} onPress={() => larger && onChange({ ...view, fontSize: larger })} />
      </View>
      {LAYERS.map(([layer, label]) => (
        <View key={layer} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Switch
            accessibilityLabel={label}
            value={layers[layer]}
            onValueChange={(on) => onChange({ ...view, layers: { ...layers, [layer]: on } })}
            trackColor={{ false: colors.border, true: colors.accent }}
            {...browserKnob(colors.text)}
            thumbColor={layers[layer] ? colors.text : colors.textSecondary}
          />
        </View>
      ))}
    </Sheet>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 6 },
  label: { flex: 1, color: c.text, fontSize: 17 },
  value: { color: c.text, fontSize: 17, minWidth: 32, textAlign: 'center' },
}));
