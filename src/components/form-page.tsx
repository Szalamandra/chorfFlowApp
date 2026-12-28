import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed } from '@/theme';

import { Button } from './button';
import { LeaveQuestion } from './leave-question';
import { Note } from './note';

type Props = {
  save: string;
  onSave: () => void;
  /** Shown above the save button. */
  problem: string | null;
  /** Asks before leaving while this is true. */
  unsaved: boolean;
  children: ReactNode;
};

/** A form with its save button always in reach, that never throws typed text away without asking. */
export function FormPage({ save, onSave, problem, unsaved, children }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  return (
    <KeyboardAvoidingView style={[styles.page, { paddingLeft: left, paddingRight: right }]} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={headerHeight}>
      <ScrollView contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        {problem && <Note kind="danger">{problem}</Note>}
        <Button label={save} kind="main" onPress={onSave} />
      </View>
      <LeaveQuestion unsaved={unsaved} message="What you typed here will be lost." stay="Keep editing" leave="Discard changes" />
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  fields: { padding: 16, paddingBottom: 40, gap: 22 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border },
}));
