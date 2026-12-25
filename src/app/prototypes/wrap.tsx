// Phase 0 prototype 1: do chords stay above the right syllable when long lines wrap?
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { sampleSections } from '@/prototypes/sample-song';
import { hasNativeSegmenter, wrapLine } from '@/prototypes/wrap-line';

const SIZES = [16, 20, 26, 34, 44];

export default function WrapPrototype() {
  const [size, setSize] = useState(20);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Wrapping' }} />
      <View style={styles.toolbar}>
        {SIZES.map((s) => (
          <Pressable key={s} onPress={() => setSize(s)} style={[styles.button, s === size && styles.buttonOn]}>
            <Text style={[styles.buttonText, s === size && styles.buttonTextOn]}>{s}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>
        Intl.Segmenter: {hasNativeSegmenter ? 'available' : 'missing, needs unicode-segmenter'}
      </Text>
      <ScrollView contentContainerStyle={styles.song}>
        {sampleSections.map((section) => (
          <View key={section.label} style={styles.section}>
            <Text style={styles.label}>{section.label}</Text>
            {section.lines.map((line, lineIndex) => (
              <View key={lineIndex} style={styles.line}>
                {wrapLine(line.text, line.chords).map((word, wordIndex) => (
                  <View key={wordIndex} style={styles.word}>
                    {word.map((segment, segmentIndex) => (
                      <View key={segmentIndex}>
                        <Text style={[styles.chord, { fontSize: size * 0.8, lineHeight: size * 1.1 }]}>
                          {segment.chord ? `${segment.chord}\u00A0` : ' '}
                        </Text>
                        <Text style={[styles.lyric, { fontSize: size, lineHeight: size * 1.35 }]}>
                          {segment.text}
                        </Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  toolbar: { flexDirection: 'row', gap: 8, padding: 12 },
  button: { minWidth: 48, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#24221F' },
  buttonOn: { backgroundColor: '#7FB5AC' },
  buttonText: { color: '#F3EEE3', fontSize: 16 },
  buttonTextOn: { color: '#141311', fontWeight: '700' },
  note: { color: '#B8B0A1', paddingHorizontal: 16, fontSize: 13 },
  song: { padding: 16, paddingBottom: 48, gap: 20 },
  section: { gap: 8 },
  label: { color: '#B8B0A1', fontSize: 13, fontWeight: '700' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' },
  // A word wider than the screen may break between its own segments.
  word: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '100%', alignItems: 'flex-end' },
  chord: { color: '#7FB5AC', fontWeight: '700' },
  lyric: { color: '#F3EEE3' },
});
