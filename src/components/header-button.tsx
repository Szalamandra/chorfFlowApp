import { Pressable } from 'react-native';

import { themed, useColors } from '@/theme';

import { FixedText } from './fixed-text';
import { Icon, type IconName } from './icon';

type Props = { label: string; plain?: boolean; onPress: () => void };

/** The button at the top right of a page. */
export function HeaderButton({ label, plain = false, onPress }: Props) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <FixedText style={plain ? styles.plain : styles.label}>{label}</FixedText>
    </Pressable>
  );
}

/** An icon at the top right of a page that leads to another one. */
export function HeaderIcon({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { text } = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.icon} onPress={onPress}>
      <Icon name={icon} size={26} color={text} />
    </Pressable>
  );
}

/** An icon at the top right of a page that switches something on or off. */
export function HeaderSwitch({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { accentText, textSecondary } = useColors();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} style={styles.icon} onPress={onPress}>
      <Icon name={icon} size={26} color={on ? accentText : textSecondary} />
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  button: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  label: { color: c.accentText, fontSize: 16, fontWeight: '600' },
  plain: { color: c.text, fontSize: 16 },
}));
