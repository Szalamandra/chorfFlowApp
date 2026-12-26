// Phase 0 prototype 3: can a thumb hit the right cell, and does the grid scroll smoothly?
import { Stack } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';

import { themed } from '@/theme';

const STRINGS = ['e', 'B', 'G', 'D', 'A', 'E'];
const MEASURES = 8;
const STEPS_PER_MEASURE = 16;
const STEPS = MEASURES * STEPS_PER_MEASURE;
const STEP_WIDTHS = [28, 36, 44];
const ROW_HEIGHTS = [36, 44, 52];
const TARGETS = 20;

type Cell = { row: number; step: number };
type TestState = { target: Cell; tries: number; hits: number } | null;

// Targets stay in the first measure, so scrolling is not part of the accuracy test.
const nextTarget = (): Cell => ({
  row: Math.floor(Math.random() * STRINGS.length),
  step: Math.floor(Math.random() * 8),
});

const GridLines = memo(function GridLines({ stepWidth, rowHeight }: { stepWidth: number; rowHeight: number }) {
  const styles = useStyles();
  return (
    <>
      {STRINGS.map((name, row) => (
        <View key={name + row} style={[styles.string, { top: (row + 0.5) * rowHeight, width: STEPS * stepWidth }]} />
      ))}
      {Array.from({ length: STEPS / 4 + 1 }, (_, beat) => (
        <View
          key={beat}
          style={[
            beat % 4 === 0 ? styles.bar : styles.beat,
            { left: beat * 4 * stepWidth, height: STRINGS.length * rowHeight },
          ]}
        />
      ))}
    </>
  );
});

export default function GridPrototype() {
  const styles = useStyles();
  const [stepWidth, setStepWidth] = useState(36);
  const [rowHeight, setRowHeight] = useState(44);
  const [notes, setNotes] = useState<Record<string, number>>({});
  const [test, setTest] = useState<TestState>(null);

  const finished = test !== null && test.tries >= TARGETS;

  const onTap = (x: number, y: number) => {
    const row = Math.floor(y / rowHeight);
    const step = Math.floor(x / stepWidth);
    if (row < 0 || row >= STRINGS.length || step < 0 || step >= STEPS) return;

    if (test && !finished) {
      const hit = row === test.target.row && step === test.target.step;
      setTest({ target: nextTarget(), tries: test.tries + 1, hits: test.hits + (hit ? 1 : 0) });
      return;
    }
    setNotes((current) => {
      const key = `${row}:${step}`;
      const { [key]: existing, ...rest } = current;
      return existing === undefined ? { ...current, [key]: (row * 2 + step) % 13 } : rest;
    });
  };

  const tap = Gesture.Tap().onEnd((event, success) => {
    if (success) runOnJS(onTap)(event.x, event.y);
  });

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Touch grid' }} />
      <Choice label="Step width" options={STEP_WIDTHS} value={stepWidth} onChange={setStepWidth} />
      <Choice label="Row height" options={ROW_HEIGHTS} value={rowHeight} onChange={setRowHeight} />

      <ScrollView horizontal style={{ flexGrow: 0 }} testID="grid-scroll">
        <GestureDetector gesture={tap}>
          <View collapsable={false} style={{ width: STEPS * stepWidth, height: STRINGS.length * rowHeight }}>
            <GridLines stepWidth={stepWidth} rowHeight={rowHeight} />
            {Object.entries(notes).map(([key, fret]) => {
              const [row = 0, step = 0] = key.split(':').map(Number);
              return (
                <View
                  key={key}
                  style={[
                    styles.note,
                    { left: step * stepWidth + 1, top: row * rowHeight + 4, width: stepWidth - 2, height: rowHeight - 8 },
                  ]}>
                  <Text style={styles.noteText}>{fret}</Text>
                </View>
              );
            })}
            {test && !finished && (
              <View
                style={[
                  styles.target,
                  {
                    left: test.target.step * stepWidth,
                    top: test.target.row * rowHeight,
                    width: stepWidth,
                    height: rowHeight,
                  },
                ]}
              />
            )}
          </View>
        </GestureDetector>
      </ScrollView>

      <Pressable style={styles.start} onPress={() => setTest({ target: nextTarget(), tries: 0, hits: 0 })}>
        <Text style={styles.startText}>Start accuracy test ({TARGETS} taps)</Text>
      </Pressable>
      <Text style={styles.result}>
        {test
          ? `${finished ? 'Result' : 'Tap the gold cell'}: ${test.hits} of ${test.tries} hit, at ${stepWidth} × ${rowHeight}`
          : 'Tap the grid to add or remove notes, and swipe to scroll through 8 measures.'}
      </Text>
    </View>
  );
}

function Choice(props: { label: string; options: number[]; value: number; onChange: (value: number) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.choice}>
      <Text style={styles.choiceLabel}>{props.label}</Text>
      {props.options.map((option) => (
        <Pressable
          key={option}
          onPress={() => props.onChange(option)}
          style={[styles.button, option === props.value && styles.buttonOn]}>
          <Text style={[styles.buttonText, option === props.value && styles.buttonTextOn]}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = themed((c) => ({
  screen: { flex: 1, padding: 12, gap: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  choiceLabel: { color: c.textSecondary, width: 88 },
  button: { minWidth: 48, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceRaised },
  buttonOn: { backgroundColor: c.accent },
  buttonText: { color: c.text, fontSize: 16 },
  buttonTextOn: { color: c.onAccent, fontWeight: '700' },
  string: { position: 'absolute', left: 0, height: 1, backgroundColor: c.textSecondary },
  beat: { position: 'absolute', top: 0, width: 1, backgroundColor: c.border },
  bar: { position: 'absolute', top: 0, width: 2, backgroundColor: c.textSecondary },
  note: { position: 'absolute', borderRadius: 6, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  noteText: { color: c.onAccent, fontWeight: '700', fontSize: 16 },
  target: { position: 'absolute', borderWidth: 3, borderColor: c.error, borderRadius: 6 },
  start: { minHeight: 52, borderRadius: 12, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  startText: { color: c.text, fontSize: 16, fontWeight: '600' },
  result: { color: c.text, fontSize: 16 },
}));
