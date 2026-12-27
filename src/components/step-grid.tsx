import { memo, useEffect, useImperativeHandle, useMemo, useRef, type RefObject } from 'react';
import { Text, View } from 'react-native';
import { FlatList, Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { stepStarts, stepTicks, tappedTick, type StepSize } from '@/music/steps';
import { themed } from '@/theme';

/** The size of one place. Both decide how well a thumb can hit it. */
const STEP_WIDTH = 40;
export const ROW_HEIGHT = 44;
const TOP = 36;
const SIDE = 30;
/** Room for the number of a very short note. */
const LEAST_WIDTH = 22;
const MARK = 17;

export type GridNote = {
  id: string;
  row: number;
  tick: number;
  durationTicks: number;
  text: string;
  /** Stands at its left edge. */
  mark?: string | undefined;
  /** What a screen reader says. */
  label: string;
};
export type GridBar = { id: string; notes: GridNote[] };
export type GridPlace = { barId: string; row: number; tick: number };
export type StepGridHandle = { showBar: (index: number) => void };

type Props = {
  /** The names of the rows, from top to bottom. */
  rows: readonly string[];
  bars: readonly GridBar[];
  /** In ticks. */
  barLength: number;
  beats: number;
  /** Where notes can go. It also decides how wide a bar is. */
  step: StepSize;
  chosen: GridPlace | null;
  onTap: (place: GridPlace) => void;
  ref?: RefObject<StepGridHandle | null>;
};

/** A touch grid of rows and time steps. Only the bars near the screen are drawn. */
export function StepGrid({ rows, bars, barLength, beats, step, chosen, onTap, ref }: Props) {
  const styles = useStyles();
  const list = useRef<FlatList<GridBar>>(null);
  const perTick = STEP_WIDTH / stepTicks(step);
  const width = barLength * perTick;
  /** Which bar stands at the left edge. Part of a bar counts as part of the number. */
  const position = useRef(0);
  // Another step size gives every bar another width, but the same bar stays in view.
  useEffect(() => list.current?.scrollToOffset({ offset: position.current * width, animated: false }), [width]);
  useImperativeHandle(ref, () => ({ showBar: (index) => list.current?.scrollToOffset({ offset: index * width, animated: true }) }));
  return (
    <View style={styles.grid}>
      <View style={styles.names}>
        {rows.map((name, i) => (
          <Text key={i} style={styles.name}>{name}</Text>
        ))}
      </View>
      <FlatList
        ref={list}
        horizontal
        data={bars}
        extraData={chosen}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => {
          position.current = nativeEvent.contentOffset.x / width;
        }}
        keyExtractor={({ id }) => id}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        initialNumToRender={3}
        windowSize={5}
        renderItem={({ item, index }) => (
          <Bar
            bar={item}
            number={index + 1}
            rows={rows.length}
            barLength={barLength}
            beats={beats}
            step={step}
            perTick={perTick}
            chosen={chosen?.barId === item.id ? chosen : null}
            onTap={onTap}
          />
        )}
      />
    </View>
  );
}

type BarProps = Pick<Props, 'barLength' | 'beats' | 'step' | 'chosen' | 'onTap'> & { bar: GridBar; number: number; rows: number; perTick: number };

const Bar = memo(function Bar({ bar, number, rows, barLength, beats, step, perTick, chosen, onTap }: BarProps) {
  const styles = useStyles();
  const height = rows * ROW_HEIGHT;
  const starts = useMemo(() => stepStarts(barLength, step), [barLength, step]);
  const beatTicks = barLength / beats;

  const tapped = (x: number, y: number) => {
    const row = Math.floor(y / ROW_HEIGHT);
    if (row < 0 || row >= rows || x < 0 || x >= barLength * perTick) return;
    onTap({ barId: bar.id, row, tick: tappedTick(bar.notes.filter((note) => note.row === row), x / perTick, step) });
  };
  const tap = Gesture.Tap().onEnd(({ x, y }, success) => {
    if (success) scheduleOnRN(tapped, x, y);
  });
  const chosenNote = chosen && bar.notes.find((note) => note.row === chosen.row && note.tick === chosen.tick);
  const chosenTicks = chosen ? (chosenNote?.durationTicks ?? Math.min(stepTicks(step), barLength - chosen.tick)) : 0;

  return (
    <View style={{ width: barLength * perTick }}>
      <View style={styles.top}>
        <Text style={styles.number}>{`Bar ${number}`}</Text>
        {Array.from({ length: beats }, (_, beat) => (
          <Text key={beat} style={[styles.beat, { left: beat * beatTicks * perTick }]}>{beat + 1}</Text>
        ))}
      </View>
      <GestureDetector gesture={tap}>
        <View collapsable={false} testID={`bar-${number}`} style={{ height }}>
          {starts.map((tick) => (
            <View key={tick} style={[styles.step, tick % beatTicks === 0 && styles.beatLine, tick === 0 && styles.barLine, { left: tick * perTick, height }]} />
          ))}
          {Array.from({ length: rows }, (_, row) => (
            <View key={row} style={[styles.row, { top: (row + 0.5) * ROW_HEIGHT }]} />
          ))}
          {bar.notes.map((note) => {
            const wide = note.durationTicks * perTick;
            const place = { left: note.tick * perTick, top: note.row * ROW_HEIGHT + 5 };
            return (
              <View key={note.id} accessible accessibilityLabel={note.label} style={[styles.note, place, { width: Math.max(LEAST_WIDTH, wide) }]}>
                <View style={[styles.tail, { width: Math.max(0, wide - 1) }]} />
                <View style={[styles.head, { width: Math.max(LEAST_WIDTH, Math.min(wide, STEP_WIDTH) - 1) }]}>
                  <Text style={styles.text}>{note.text}</Text>
                </View>
              </View>
            );
          })}
          {chosen && (
            <View
              pointerEvents="none"
              style={[styles.chosen, { left: chosen.tick * perTick - 1, top: chosen.row * ROW_HEIGHT + 2, width: Math.max(LEAST_WIDTH, chosenTicks * perTick) + 1 }]}
            />
          )}
          {/* On the left edge of its note, above everything else. */}
          {bar.notes.map(
            ({ id, tick, row, mark }) =>
              mark && (
                <Text key={id} style={[styles.mark, { left: tick * perTick - MARK / 2, top: (row + 0.5) * ROW_HEIGHT - MARK / 2 }]}>
                  {mark}
                </Text>
              ),
          )}
        </View>
      </GestureDetector>
    </View>
  );
});

const useStyles = themed((c) => ({
  grid: { flexDirection: 'row' },
  names: { width: SIDE, paddingTop: TOP },
  name: { height: ROW_HEIGHT, lineHeight: ROW_HEIGHT, textAlign: 'center', color: c.textSecondary, fontSize: 15, fontWeight: '700' },
  top: { height: TOP },
  number: { color: c.accentText, fontSize: 13, fontWeight: '600', paddingLeft: 4 },
  beat: { position: 'absolute', bottom: 1, width: STEP_WIDTH, textAlign: 'center', color: c.textSecondary, fontSize: 13 },
  step: { position: 'absolute', top: 0, width: 1, backgroundColor: c.border },
  beatLine: { backgroundColor: c.textSecondary, opacity: 0.55 },
  barLine: { width: 2, backgroundColor: c.textSecondary, opacity: 1 },
  row: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: c.textSecondary },
  note: { position: 'absolute', height: ROW_HEIGHT - 10 },
  tail: { position: 'absolute', left: 1, top: 0, bottom: 0, borderRadius: 8, backgroundColor: c.accent, opacity: 0.35 },
  head: { marginLeft: 1, height: '100%', borderRadius: 8, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  text: { color: c.onAccent, fontSize: 17, fontWeight: '700' },
  mark: { position: 'absolute', width: MARK, height: MARK, lineHeight: MARK - 1, borderRadius: MARK / 2, overflow: 'hidden', textAlign: 'center', backgroundColor: c.surfaceRaised, color: c.accentText, fontSize: 13, fontWeight: '700' },
  chosen: { position: 'absolute', height: ROW_HEIGHT - 4, borderWidth: 2, borderRadius: 9, borderColor: c.text },
}));
