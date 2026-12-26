import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { ChoiceRow } from '@/components/choice-row';
import { Note } from '@/components/note';
import type { AppPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { themed } from '@/theme';

export default function SettingsScreen() {
  const styles = useStyles();
  const { settings, update } = useSettings();
  const [problem, setProblem] = useState<string | null>(null);

  const change = (changes: Partial<AppPrefs>) => {
    setProblem(null);
    update(changes).catch((error: unknown) => setProblem(`Not saved: ${error instanceof Error ? error.message : String(error)}`));
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: 'Settings' }} />
      {problem && <Note kind="danger">{problem}</Note>}
      <ChoiceRow
        label="Theme"
        value={settings.theme}
        onChange={(theme) => change({ theme })}
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
          { value: 'system', label: 'Same as phone' },
        ]}
      />
      <View style={styles.group}>
        <ChoiceRow
          label="Chord names"
          value={settings.chordNaming}
          onChange={(chordNaming) => change({ chordNaming })}
          options={[
            { value: 'english', label: 'English' },
            { value: 'hungarian', label: 'Hungarian' },
          ]}
        />
        <Note>{settings.chordNaming === 'english' ? 'B is a half tone below C, and Bb is a whole tone below.' : 'H is a half tone below C, and B is a whole tone below.'}</Note>
      </View>
      <View style={styles.group}>
        <Text style={styles.heading}>Your songs</Text>
        <Link href="/backup" style={styles.link}>Back up and restore</Link>
      </View>
      <View style={styles.group}>
        <Text style={styles.heading}>Test pages</Text>
        <Note>For checking the app on a phone. They disappear once those checks are done.</Note>
        <Link href="/prototypes/grid" style={styles.link}>Touch grid</Link>
      </View>
    </ScrollView>
  );
}

const useStyles = themed((c) => ({
  page: { padding: 16, paddingBottom: 64, gap: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  group: { gap: 8 },
  heading: { color: c.text, fontSize: 16, fontWeight: '600' },
  link: { color: c.accentText, fontSize: 16, paddingVertical: 14, textDecorationLine: 'underline' },
}));
