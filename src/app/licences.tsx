import { Stack } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Note } from '@/components/note';
import licences from '@/settings/licences.json';
import { themed } from '@/theme';

/** The work of others that asks to be named here. */
export default function LicencesScreen() {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 48 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen options={{ title: 'Licences' }} />
      <Note>ChordFlow uses the free work of others for sheet music, music files and finding the chords in recordings. These are their licences.</Note>
      {licences.map(({ name, use, text }) => (
        <View key={name} style={styles.group}>
          <Text accessibilityRole="header" style={styles.name}>{name}</Text>
          <Text style={styles.use}>{use}</Text>
          {/* The lines of the files are made for a wide page. */}
          {text.split(/\n\s*\n/).map((paragraph, i) => (
            <Note key={i}>{paragraph.replace(/\s*\n\s*/g, ' ')}</Note>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = themed((c) => ({
  page: { paddingTop: 16, gap: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  group: { gap: 10 },
  name: { color: c.text, fontSize: 18, fontWeight: '700' },
  use: { color: c.text, fontSize: 16, lineHeight: 23 },
}));
