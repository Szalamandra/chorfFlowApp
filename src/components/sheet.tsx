import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed } from '@/theme';

type Props = { title: string; message?: string; onClose: () => void; children: ReactNode };

/** A panel at the bottom of the screen for a menu or a question. React Native's Alert does nothing in the browser. */
export function Sheet({ title, message, onClose, children }: Props) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
      <View style={styles.page}>
        <Pressable accessibilityLabel="Close" style={styles.shade} onPress={onClose} />
        <View style={styles.sheet}>
          {/* In landscape, a panel can be taller than the screen. */}
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 20 + bottom }]}>
            <View style={styles.head}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              {/* A question has its own button for changing your mind. */}
              {!message && (
                <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
                  <Text style={styles.closeLabel}>Close</Text>
                </Pressable>
              )}
            </View>
            {message && <Text style={styles.message}>{message}</Text>}
            <View style={styles.actions}>{children}</View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  shade: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.shade },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '92%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: c.border, backgroundColor: c.surface },
  content: { padding: 20, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  close: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, marginRight: -12 },
  closeLabel: { color: c.accentText, fontSize: 16, fontWeight: '600' },
  title: { flex: 1, color: c.text, fontSize: 21, fontWeight: '700' },
  message: { color: c.textSecondary, fontSize: 16, lineHeight: 23 },
  actions: { gap: 8, marginTop: 4 },
}));
