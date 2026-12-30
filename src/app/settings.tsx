import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChoiceRow } from '@/components/choice-row';
import { Note } from '@/components/note';
import { notSaved } from '@/problem';
import type { AppPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { themed } from '@/theme';

import { expo } from '../../app.json';

const LIGHTS: Record<AppPrefs['lights'], string> = {
  lines: 'The line at the reading guide lights up.',
  bars: 'In guitar tabs, piano notes and chord charts, the current bar lights up too.',
  chords: 'Chords in charts light up by themselves. Chords above words light up once you have tapped along with them.',
};

export default function SettingsScreen() {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const [problem, setProblem] = useState<string | null>(null);

  const change = (changes: Partial<AppPrefs>) => {
    setProblem(null);
    update(changes).catch((error: unknown) => setProblem(notSaved(error)));
  };

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 48 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }]}>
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
        <Text style={styles.heading}>Practice</Text>
        <ChoiceRow
          label="What lights up"
          value={settings.lights}
          onChange={(lights) => change({ lights })}
          options={[
            { value: 'lines', label: 'Lines' },
            { value: 'bars', label: 'Lines and bars' },
            { value: 'chords', label: 'Chords too' },
          ]}
        />
        <Note>{LIGHTS[settings.lights]}</Note>
        <View style={styles.space} />
        <ChoiceRow
          label="Repeats"
          value={settings.repeats ? 'back' : 'down'}
          onChange={(repeats) => change({ repeats: repeats === 'back' })}
          options={[
            { value: 'back', label: 'Go back' },
            { value: 'down', label: 'Only move down' },
          ]}
        />
        <Note>
          {settings.repeats
            ? 'When a chorus is sung again but stands only once in the text, the text goes back to it.'
            : 'Lines that are sung again are left out, so the song is shorter.'}{' '}
          An icon in practice mode changes this for one song.
        </Note>
      </View>
      <View style={styles.group}>
        <Text style={styles.heading}>Your songs</Text>
        <Link href="/backup" style={styles.link}>Back up and restore</Link>
      </View>
      <Link href="/licences" style={styles.link}>Licences</Link>
      <Note>{`ChordFlow ${expo.version} (build ${expo.android.versionCode})`}</Note>
    </ScrollView>
  );
}

const useStyles = themed((c) => ({
  page: { paddingTop: 16, gap: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  group: { gap: 8 },
  space: { height: 8 },
  heading: { color: c.text, fontSize: 16, fontWeight: '600' },
  link: { color: c.accentText, fontSize: 16, paddingVertical: 14, textDecorationLine: 'underline' },
}));
