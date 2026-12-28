import { Stack } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useStore } from 'zustand';

import { FixedText } from '@/components/fixed-text';
import { openSong } from '@/storage/editor';
import { themed } from '@/theme';

/** The top of an editor page, with undo and redo for the open song. */
export function EditorHeader({ title, onDone }: { title: string; onDone: () => void }) {
  const styles = useStyles();
  const canUndo = useStore(openSong.store, ({ history }) => (history?.past.length ?? 0) > 0);
  const canRedo = useStore(openSong.store, ({ history }) => (history?.future.length ?? 0) > 0);
  return (
    <Stack.Screen
      options={{
        title,
        headerRight: () => (
          <View style={styles.buttons}>
            <HeaderButton label="Undo" disabled={!canUndo} onPress={openSong.undo} />
            <HeaderButton label="Redo" disabled={!canRedo} onPress={openSong.redo} />
            <HeaderButton label="Done" gold onPress={onDone} />
          </View>
        ),
      }}
    />
  );
}

function HeaderButton({ label, gold = false, disabled = false, onPress }: { label: string; gold?: boolean; disabled?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}>
      <FixedText style={[styles.label, gold && styles.gold]}>{label}</FixedText>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  buttons: { flexDirection: 'row' },
  button: { minWidth: 48, minHeight: 48, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  label: { color: c.text, fontSize: 16 },
  gold: { color: c.accentText, fontWeight: '600' },
  disabled: { opacity: 0.4 },
}));
