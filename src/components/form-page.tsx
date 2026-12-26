import { useNavigation, usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed } from '@/theme';

import { Button } from './button';
import { Note } from './note';
import { Sheet } from './sheet';

type Props = {
  save: string;
  onSave: () => void;
  /** Shown above the save button. */
  problem: string | null;
  /** Asks before leaving while this is true. */
  unsaved: boolean;
  children: ReactNode;
};

type LeaveAction = Parameters<NonNullable<Parameters<typeof usePreventRemove>[1]>>[0]['data']['action'];

/** A form with its save button always in reach, that never throws typed text away without asking. */
export function FormPage({ save, onSave, problem, unsaved, children }: Props) {
  const styles = useStyles();
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [leaving, setLeaving] = useState<LeaveAction | null>(null);
  usePreventRemove(unsaved, ({ data }) => setLeaving(data.action));

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={headerHeight}>
      <ScrollView contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        {problem && <Note kind="danger">{problem}</Note>}
        <Button label={save} kind="main" onPress={onSave} />
      </View>
      {leaving && (
        <Sheet title="Leave without saving?" message="What you typed here will be lost." onClose={() => setLeaving(null)}>
          <Button label="Keep editing" onPress={() => setLeaving(null)} />
          <Button
            label="Discard changes"
            kind="danger"
            onPress={() => {
              setLeaving(null);
              navigation.dispatch(leaving);
            }}
          />
        </Sheet>
      )}
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  fields: { padding: 16, paddingBottom: 40, gap: 22 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border },
}));
