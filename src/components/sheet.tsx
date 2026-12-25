import type { ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed, TITLE_FONT } from '@/theme';

type Props = { title: string; message?: string; onClose: () => void; children: ReactNode };

/** A panel at the bottom of the screen for a menu or a question. React Native's Alert does nothing in the browser. */
export function Sheet({ title, message, onClose, children }: Props) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.page}>
        <Pressable accessibilityLabel="Close" style={styles.shade} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 20 + bottom }]}>
          <Text style={styles.title}>{title}</Text>
          {message && <Text style={styles.message}>{message}</Text>}
          <View style={styles.actions}>{children}</View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  shade: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.shade },
  sheet: { width: '100%', maxWidth: 560, padding: 20, gap: 8, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: c.header },
  title: { color: c.text, fontSize: 21, fontFamily: TITLE_FONT },
  message: { color: c.muted, fontSize: 16, lineHeight: 23 },
  actions: { gap: 8, marginTop: 12 },
}));
