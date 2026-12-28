import { Pressable, View } from 'react-native';

import { FixedText } from '@/components/fixed-text';
import { isBlackKey } from '@/music/note-names';
import { themed } from '@/theme';
import { instrumentColors as key } from '@/theme/colors';

/** The lowest and the highest key of a piano: A0 and C8. */
const [LOWEST, HIGHEST] = [21, 108];
export const OCTAVES = { first: 0, last: 7 };
const WHITE_KEYS = 8;

/** The key that begins an octave. */
const startOf = (octave: number) => (octave + 1) * 12;
/** The octave that shows this key: the current one if it can, or else the key's own. */
export function octaveFor(midi: number, current: number): number {
  if (midi >= startOf(current) && midi <= startOf(current + 1)) return current;
  return Math.max(OCTAVES.first, Math.min(OCTAVES.last, Math.floor(midi / 12) - 1));
}

type Props = {
  octave: number;
  /** The keys that the chosen hand plays at the chosen time, and those of the other hand. */
  own: ReadonlySet<number>;
  other: ReadonlySet<number>;
  /** Without an octave. */
  nameOf: (midi: number) => string;
  disabled: boolean;
  /** Stands beside the grid, where there is little height. */
  aside: boolean;
  onKey: (midi: number) => void;
};

/** The keys of a piano from one C to the next. */
export function PianoKeys({ octave, own, other, nameOf, disabled, aside, onKey }: Props) {
  const styles = useStyles();
  const start = startOf(octave);
  const keys = Array.from({ length: 13 }, (_, i) => start + i);
  const white = keys.filter((midi) => !isBlackKey(midi));

  const draw = (midi: number, black: boolean) => {
    const missing = midi < LOWEST || midi > HIGHEST;
    const [chosen, others] = [own.has(midi), other.has(midi)];
    return (
      <Pressable
        key={midi}
        accessibilityRole="button"
        accessibilityLabel={`Key ${nameOf(midi)}${Math.floor(midi / 12) - 1}`}
        accessibilityState={{ selected: chosen, disabled: disabled || missing }}
        disabled={disabled || missing}
        onPress={() => onKey(midi)}
        style={({ pressed }) => [
          black ? styles.black : styles.white,
          black && { left: `${(white.filter((other) => other < midi).length / WHITE_KEYS) * 100}%` },
          chosen && styles.chosen,
          others && styles.other,
          pressed && styles.pressed,
          missing && styles.missing,
        ]}>
        <FixedText style={[styles.name, black && styles.nameOnBlack, chosen && styles.nameOnGold]}>
          {black ? (chosen || others ? nameOf(midi) : '') : `${nameOf(midi)}${midi % 12 === 0 ? Math.floor(midi / 12) - 1 : ''}`}
        </FixedText>
      </Pressable>
    );
  };
  return (
    <View style={[styles.keys, aside && styles.keysAside, disabled && styles.disabled]}>
      {white.map((midi) => draw(midi, false))}
      {keys.filter(isBlackKey).map((midi) => draw(midi, true))}
    </View>
  );
}

const useStyles = themed((c) => ({
  keys: { flexDirection: 'row', height: 132 },
  // Takes the height that is left on a phone on its side.
  keysAside: { flex: 1, height: 'auto', minHeight: 72, maxHeight: 132 },
  white: { flex: 1, borderRadius: 6, borderWidth: 1, borderColor: key.ebony, backgroundColor: key.ivory, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 8 },
  // Stands over the gap between two white keys.
  black: { position: 'absolute', top: 0, height: '59%', width: '8.6%', marginLeft: '-4.3%', borderBottomLeftRadius: 5, borderBottomRightRadius: 5, borderWidth: 1, borderColor: c.border, backgroundColor: key.ebony, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 6 },
  chosen: { backgroundColor: key.gold },
  other: { borderWidth: 3, borderColor: key.gold },
  pressed: { backgroundColor: c.accentPressed },
  missing: { opacity: 0.25 },
  disabled: { opacity: 0.5 },
  name: { color: key.ebony, fontSize: 15, fontWeight: '600' },
  nameOnBlack: { color: key.ivory, fontSize: 12 },
  nameOnGold: { color: key.onGold },
}));
