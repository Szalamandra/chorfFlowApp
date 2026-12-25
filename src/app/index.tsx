// Phase 0 only: a menu for the throwaway prototypes. Replaced by the library in Phase 2.
import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

const prototypes = [
  { href: '/prototypes/wrap', title: '1. Wrapping', question: 'Do chords stay above the right syllable?' },
  { href: '/prototypes/pdf', title: '2. PDF', question: 'Do fonts, landscape, page breaks and page numbers work?' },
  { href: '/prototypes/grid', title: '3. Touch grid', question: 'Can you place notes accurately with a thumb?' },
] as const;

export default function PrototypeMenu() {
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'ChordFlow prototypes' }} />
      {prototypes.map((p) => (
        <Link key={p.href} href={p.href} style={styles.link}>
          <Text style={styles.title}>{p.title + '\n'}</Text>
          <Text style={styles.question}>{p.question}</Text>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  link: { backgroundColor: '#24221F', borderRadius: 12, padding: 16 },
  title: { color: '#F3EEE3', fontSize: 18, fontWeight: '600' },
  question: { color: '#B8B0A1', fontSize: 14 },
});
