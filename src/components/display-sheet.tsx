import { Switch, Text, View } from 'react-native';

import type { AppPrefs, Layers, SongViewPrefs } from '@/settings/prefs';
import { themed, useColors } from '@/theme';

import { Button } from './button';
import { ChoiceRow } from './choice-row';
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

type Countdown = AppPrefs['countdown'];

const COUNTDOWNS: { value: Countdown; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 3, label: '3 s' },
  { value: 5, label: '5 s' },
  { value: 10, label: '10 s' },
];

type Props = {
  view: SongViewPrefs;
  onChange: (view: SongViewPrefs) => void;
  /** Only in practice mode. */
  countdown?: { value: Countdown; onChange: (value: Countdown) => void };
  onClose: () => void;
};

/** Text size, and what a song shows. Hiding something never changes the song. */
export function DisplaySheet({ view, onChange, countdown, onClose }: Props) {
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
      {countdown && (
        <View style={styles.countdown}>
          <ChoiceRow label="Countdown before the first line" options={COUNTDOWNS} {...countdown} />
        </View>
      )}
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
  countdown: { borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 12 },
  label: { flex: 1, color: c.text, fontSize: 17 },
  value: { color: c.text, fontSize: 17, minWidth: 32, textAlign: 'center' },
}));
