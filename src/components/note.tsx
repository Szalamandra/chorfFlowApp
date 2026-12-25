import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { themed } from '@/theme';

/** A short explanation or status in small text. */
export function Note({ children, kind = 'muted' }: { children: ReactNode; kind?: 'muted' | 'warning' | 'danger' }) {
  const styles = useStyles();
  return (
    <Text accessibilityLiveRegion={kind === 'muted' ? 'none' : 'polite'} style={[styles.note, styles[kind]]}>
      {children}
    </Text>
  );
}

const useStyles = themed((c) => ({
  note: { fontSize: 15, lineHeight: 22 },
  muted: { color: c.muted },
  warning: { color: c.warning },
  danger: { color: c.danger },
}));
