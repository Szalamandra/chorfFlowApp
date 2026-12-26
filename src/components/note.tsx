import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { themed } from '@/theme';

/** A short explanation or status in small text. */
export function Note({ children, kind = 'plain' }: { children: ReactNode; kind?: 'plain' | 'success' | 'warning' | 'danger' }) {
  const styles = useStyles();
  return (
    <Text accessibilityLiveRegion={kind === 'plain' ? 'none' : 'polite'} style={[styles.note, styles[kind]]}>
      {children}
    </Text>
  );
}

const useStyles = themed((c) => ({
  note: { fontSize: 15, lineHeight: 22 },
  plain: { color: c.textSecondary },
  success: { color: c.success },
  warning: { color: c.accentText },
  danger: { color: c.error },
}));
