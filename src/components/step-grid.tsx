import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type RefObject } from 'react';
import { Animated, Text, View } from 'react-native';
import { FlatList, Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { stepStarts, stepTicks, type StepSize } from '@/music/steps';
import { FixedText } from './fixed-text';
import { themed } from '@/theme';

const STEP_WIDTH = 40;
const TOP = 36;
const HEADING = 24;
/** Room for the number of a very short note. */
const LEAST_WIDTH = 22;
const MARK = 17;

type GridNote = {
  id: string;
  row: number;
  tick: number;
  durationTicks: number;
  text: string;
  /** Stands at its left edge. */
  mark?: string | undefined;
  outlined?: boolean;
  /** Touches the bar line before or after it, because the note goes on there. */
  from?: boolean;
  on?: boolean;
  /** What a screen reader says. */
  label: string;
};
export type GridBar = { id: string; notes: GridNote[] };
export type GridRow = {
  name: string;
  /** Stands above the row, as the name of a group. */
  heading?: string;
};
/** The rows `from` to `to` during a time. */
export type GridChoice = { barId: string; tick: number; ticks: number; from: number; to: number };
export type GridTap = { barId: string; row: number; tick: number };
/** Where each row starts, below the line with the beats. */
export function rowTops(rows: readonly GridRow[], rowHeight: number): number[] {
  let y = 0;
  return rows.map(({ heading }) => {
    const top = y + (heading ? HEADING : 0);
    y = top + rowHeight;
    return top;
  });
}

export type StepGridHandle = {
  showBar: (index: number) => void;
  /** For a bar that was just added: scrolls as soon as the grid has grown. Before that, the old end would stop it. */
  showNewBar: (index: number) => void;
  /** Scrolls only when this time can't be seen. */
  showTime: (index: number, tick: number) => void;
};

type Props = {
  /** From top to bottom. */
  rows: readonly GridRow[];
  rowHeight: number;
  /** Room for the names of the rows. */
  side: number;
  bars: readonly GridBar[];
  /** In ticks. */
  barLength: number;
  beats: number;
  /** Where notes can go. It also decides how wide a bar is. */
  step: StepSize;
  chosen: GridChoice | null;
  /** Gets the exact time under the finger. */
  onTap: (tap: GridTap) => void;
  /** How far the page around the grid has scrolled down. The beats stay in view. */
  scrolled: Animated.Value;
  ref?: RefObject<StepGridHandle | null>;
};

/** A touch grid of rows and time steps. Only the bars near the screen are drawn. */
export function StepGrid({ rows, rowHeight, side, bars, barLength, beats, step, chosen, onTap, scrolled, ref }: Props) {
  const styles = useStyles();
  const list = useRef<FlatList<GridBar>>(null);
  const perTick = STEP_WIDTH / stepTicks(step);
  const width = barLength * perTick;
  const tops = useMemo(() => rowTops(rows, rowHeight), [rows, rowHeight]);
  // Every change gives a new function, but only the changed bar has to be drawn again.
  const latest = useRef(onTap);
  useEffect(() => {
    latest.current = onTap;
  }, [onTap]);
  const tapped = useCallback((tap: GridTap) => latest.current(tap), []);
  /** Which bar stands at the left edge. Part of a bar counts as part of the number. */
  const position = useRef(0);
  const visible = useRef(0);
  const newBar = useRef<number | null>(null);
  // Another step size gives every bar another width, but the same bar stays in view.
  useEffect(() => list.current?.scrollToOffset({ offset: position.current * width, animated: false }), [width]);
  useImperativeHandle(ref, () => ({
    showBar: (index) => list.current?.scrollToOffset({ offset: index * width, animated: true }),
    showNewBar: (index) => {
      newBar.current = index;
    },
    showTime: (index, tick) => {
      const [x, from] = [index * width + tick * perTick, position.current * width];
      if (x < from || x + STEP_WIDTH > from + visible.current) list.current?.scrollToOffset({ offset: Math.max(0, x - visible.current / 4), animated: true });
    },
  }));
  return (
    <View style={styles.grid}>
      <View style={{ width: side }}>
        <Animated.View style={[styles.top, { transform: [{ translateY: scrolled }] }]} />
        {rows.map(({ name, heading }, i) => (
          <View key={i}>
            {heading && <View style={{ height: HEADING }} />}
            <View style={{ height: rowHeight, justifyContent: 'center' }}>
              <FixedText numberOfLines={1} style={styles.name}>{name}</FixedText>
            </View>
          </View>
        ))}
      </View>
      <FlatList
        ref={list}
        horizontal
        data={bars}
        extraData={chosen}
        scrollEventThrottle={16}
        onLayout={({ nativeEvent }) => {
          visible.current = nativeEvent.layout.width;
        }}
        onScroll={({ nativeEvent }) => {
          position.current = nativeEvent.contentOffset.x / width;
        }}
        onContentSizeChange={() => {
          if (newBar.current !== null) list.current?.scrollToOffset({ offset: newBar.current * width, animated: true });
          newBar.current = null;
        }}
        keyExtractor={({ id }) => id}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        initialNumToRender={3}
        windowSize={5}
        renderItem={({ item, index }) => (
          <Bar
            bar={item}
            number={index + 1}
            tops={tops}
            rowHeight={rowHeight}
            barLength={barLength}
            beats={beats}
            step={step}
            perTick={perTick}
            chosen={chosen?.barId === item.id ? chosen : null}
            onTap={tapped}
            scrolled={scrolled}
          />
        )}
      />
      {/* Stay in place while the bars move. */}
      {rows.map(
        ({ heading }, i) =>
          heading && (
            <View key={i} pointerEvents="none" style={[styles.heading, { top: TOP + (tops[i] ?? 0) - HEADING }]}>
              <FixedText style={styles.headingText}>{heading}</FixedText>
            </View>
          ),
      )}
    </View>
  );
}

type BarProps = Pick<Props, 'barLength' | 'beats' | 'step' | 'chosen' | 'onTap' | 'rowHeight' | 'scrolled'> & { bar: GridBar; number: number; tops: readonly number[]; perTick: number };

/** Compares the notes and rows by what is in them. Building them again doesn't make them different. */
const looksSame = (before: BarProps, after: BarProps) =>
  (Object.keys(after) as (keyof BarProps)[]).every((key) => {
    const [a, b] = [before[key], after[key]];
    return a === b || ((key === 'bar' || key === 'tops' || key === 'chosen') && JSON.stringify(a) === JSON.stringify(b));
  });

const Bar = memo(function Bar({ bar, number, tops, rowHeight, barLength, beats, step, perTick, chosen, onTap, scrolled }: BarProps) {
  const styles = useStyles();
  const height = (tops.at(-1) ?? 0) + rowHeight;
  const starts = useMemo(() => stepStarts(barLength, step), [barLength, step]);
  const beatTicks = barLength / beats;

  const tapped = (x: number, y: number) => {
    // A tap on a heading counts for the row below it.
    const row = tops.findIndex((top) => y < top + rowHeight);
    if (row < 0 || y < 0 || x < 0 || x >= barLength * perTick) return;
    onTap({ barId: bar.id, row, tick: x / perTick });
  };
  const tap = Gesture.Tap().onEnd(({ x, y }, success) => {
    if (success) scheduleOnRN(tapped, x, y);
  });
  const topOf = (row: number) => tops[row] ?? 0;

  return (
    <View style={{ width: barLength * perTick }}>
      <Animated.View style={[styles.top, { transform: [{ translateY: scrolled }] }]}>
        <FixedText maxFontSizeMultiplier={1.1} style={styles.number}>{`Bar ${number}`}</FixedText>
        {Array.from({ length: beats }, (_, beat) => (
          <FixedText key={beat} maxFontSizeMultiplier={1.1} style={[styles.beat, { left: beat * beatTicks * perTick }]}>{beat + 1}</FixedText>
        ))}
      </Animated.View>
      <GestureDetector gesture={tap}>
        <View collapsable={false} testID={`bar-${number}`} style={{ height }}>
          {starts.map((tick) => (
            <View key={tick} style={[styles.step, tick % beatTicks === 0 && styles.beatLine, tick === 0 && styles.barLine, { left: tick * perTick, height }]} />
          ))}
          {tops.map((top) => (
            <View key={top} style={[styles.row, { top: top + rowHeight / 2 }]} />
          ))}
          {bar.notes.map((note) => {
            const wide = note.durationTicks * perTick;
            const place = { left: note.tick * perTick, top: topOf(note.row) + rowHeight * 0.12, height: rowHeight * 0.76 };
            return (
              <View key={note.id} accessible accessibilityLabel={note.label} style={[styles.note, place, { width: Math.max(LEAST_WIDTH, wide) }]}>
                <View style={[styles.tail, note.outlined && styles.tailOutlined, { width: Math.max(0, wide - (note.on ? 0 : 1)) }, note.on && styles.on, note.from && styles.from]} />
                <View style={[styles.head, note.outlined && styles.headOutlined, { width: Math.max(LEAST_WIDTH, Math.min(wide, STEP_WIDTH) - (note.on ? 0 : 1)) }, note.on && wide <= STEP_WIDTH && styles.on, note.from && styles.from]}>
                  <FixedText style={[styles.text, note.outlined && styles.textOutlined]}>{note.text}</FixedText>
                </View>
              </View>
            );
          })}
          {chosen && (
            <View
              pointerEvents="none"
              style={[styles.chosen, { left: chosen.tick * perTick - 1, top: topOf(chosen.from) + 2, height: topOf(chosen.to) - topOf(chosen.from) + rowHeight - 4, width: Math.max(LEAST_WIDTH, chosen.ticks * perTick) + 1 }]}
            />
          )}
          {/* On the left edge of its note, above everything else. */}
          {bar.notes.map(
            ({ id, tick, row, mark }) =>
              mark && (
                <Text key={id} allowFontScaling={false} style={[styles.mark, { left: tick * perTick - MARK / 2, top: topOf(row) + (rowHeight - MARK) / 2 }]}>
                  {mark}
                </Text>
              ),
          )}
        </View>
      </GestureDetector>
    </View>
  );
}, looksSame);

const useStyles = themed((c) => ({
  grid: { flexDirection: 'row' },
  heading: { position: 'absolute', left: 8, height: HEADING, justifyContent: 'center', backgroundColor: c.background, paddingRight: 6 },
  headingText: { color: c.textSecondary, fontSize: 14, fontWeight: '700' },
  name: { textAlign: 'center', color: c.textSecondary, fontSize: 15, fontWeight: '700' },
  // Above the notes that scroll under it.
  top: { height: TOP, zIndex: 1, backgroundColor: c.background },
  number: { color: c.accentText, fontSize: 13, fontWeight: '600', paddingLeft: 4 },
  beat: { position: 'absolute', bottom: 1, width: STEP_WIDTH, textAlign: 'center', color: c.textSecondary, fontSize: 13 },
  step: { position: 'absolute', top: 0, width: 1, backgroundColor: c.border },
  beatLine: { backgroundColor: c.textSecondary, opacity: 0.55 },
  barLine: { width: 2, backgroundColor: c.textSecondary, opacity: 1 },
  row: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: c.textSecondary },
  note: { position: 'absolute' },
  tail: { position: 'absolute', left: 1, top: 0, bottom: 0, borderRadius: 8, backgroundColor: c.accent, opacity: 0.35 },
  head: { marginLeft: 1, height: '100%', borderRadius: 8, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  tailOutlined: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: c.accentText, opacity: 0.6 },
  headOutlined: { backgroundColor: c.surface, borderWidth: 2, borderColor: c.accentText },
  on: { borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  from: { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  text: { color: c.onAccent, fontSize: 17, fontWeight: '700' },
  textOutlined: { color: c.text },
  mark: { position: 'absolute', width: MARK, height: MARK, lineHeight: MARK - 1, borderRadius: MARK / 2, overflow: 'hidden', textAlign: 'center', backgroundColor: c.surfaceRaised, color: c.accentText, fontSize: 13, fontWeight: '700' },
  chosen: { position: 'absolute', borderWidth: 2, borderRadius: 9, borderColor: c.text },
}));
