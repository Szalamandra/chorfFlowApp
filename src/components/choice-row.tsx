import { Pressable, Text, View } from 'react-native';

import { themed } from '@/theme';

type Props<Value> = {
  label: string;
  /** Hides the label on screen where the options explain themselves. Screen readers still read it. */
  hideLabel?: boolean;
  /** Less space around the options, for a row with another button beside it. */
  tight?: boolean;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

/** A few options side by side, of which one is chosen. */
export function ChoiceRow<Value extends string | number>({ label, hideLabel = false, tight = false, options, value, onChange }: Props<Value>) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      {!hideLabel && <Text style={styles.label}>{label}</Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              onPress={() => onChange(option.value)}
              style={[styles.option, tight && styles.tight, chosen && styles.chosen]}>
              <Text style={[styles.optionLabel, chosen && styles.chosenLabel]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  // Wraps instead of leaving the screen, also in a row with other buttons.
  group: { gap: 8, maxWidth: '100%' },
  label: { color: c.text, fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignSelf: 'flex-start' },
  option: { minWidth: 48, minHeight: 48, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  tight: { paddingHorizontal: 9 },
  chosen: { backgroundColor: c.surfaceRaised, borderColor: c.accentText },
  optionLabel: { color: c.text, fontSize: 16 },
  chosenLabel: { color: c.accentText, fontWeight: '600' },
}));
