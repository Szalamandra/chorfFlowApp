import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { advance, landing, lineAt, range, samePlace, stack, timeAt, type LineBox } from '@/practice/scroll';
import type { ChordNaming } from '@/music/chord';
import { layoutTab } from '@/music/tab-layout';
import { shownItems, typedTabSize, type ShownItem, type ShownSection } from '@/song/shown';
import { themed } from '@/theme';

import { FRET_SCALE } from '../tab-rows';
import { PracticeLine, type PracticeItem } from './practice-line';

/** The reading guide stands at this part of the height. */
const GUIDE = 0.35;
/** After a finger or a wheel moved the text, playing waits until it has been still for this long. */
const SETTLE_MS = 150;
/** A longer pause between two frames counts as this, so the text never leaps ahead. */
const LONGEST_FRAME_MS = 100;
const DOT = 9;
const HEAD = 'head';
const SIDES = { paddingLeft: 22, paddingRight: 18 };

function practiceItems(item: ShownItem, width: number, fontSize: number): PracticeItem[] {
  if (item.kind !== 'tab') return [item];
  return layoutTab(item.tab, width, fontSize * FRET_SCALE).map((row, i) => ({ id: row.id, kind: 'row', row, tuning: item.tab.tuning, first: i === 0 }));
}

export type PracticeHandle = {
  /** Gets ready to play, and tells whether that is from the first line. */
  prepare: () => 'start' | 'middle';
  toStart: () => void;
};

type Props = {
  sections: readonly ShownSection[];
  /** Shown above the first line. */
  head: ReactNode;
  fontSize: number;
  naming: ChordNaming;
  /** The text moves while this is true. */
  running: boolean;
  /** How long the whole song takes, in seconds. */
  length: number;
  onPassed: (seconds: number) => void;
  onEnd: () => void;
  ref: RefObject<PracticeHandle | null>;
};

/**
 * The text of a song, moving past a fixed reading guide.
 *
 * `at` is the point of the page that stands at the guide, and everything follows from it. It is kept as an exact
 * number, because the screen can only scroll by whole dots. It changes on the thread that draws, so other work
 * in the app can't make the text stutter.
 */
export function PracticeSong({ sections, head, fontSize, naming, running, length, onPassed, onEnd, ref }: Props) {
  const styles = useStyles();
  const [{ width, height }, setWindow] = useState({ width: 0, height: 0 });
  const textWidth = width - SIDES.paddingLeft - SIDES.paddingRight;
  const guide = Math.round(height * GUIDE);

  const scroller = useAnimatedRef<Animated.ScrollView>();
  const lines = useSharedValue<LineBox[]>([]);
  const at = useSharedValue(0);
  const guideAt = useSharedValue(0);
  const moving = useSharedValue(false);
  const seconds = useSharedValue(length);
  const touching = useSharedValue(false);
  const settling = useSharedValue(0);
  const jumping = useSharedValue(false);

  useEffect(() => guideAt.set(guide), [guide, guideAt]);
  useEffect(() => moving.set(running), [running, moving]);
  useEffect(() => seconds.set(length), [length, seconds]);

  // The heading, labels and lines, from top to bottom. Their places follow from their heights, because the
  // browser preview reports when something gets another size, but not when it only moves.
  const items = useMemo(() => {
    let number = 0;
    return [
      { id: HEAD, gap: 0, isLine: false as const, label: null },
      ...sections.flatMap(({ id, label, lines: shown }) => [
        ...(label === null ? [] : [{ id: `label ${id}`, gap: fontSize * 1.1, isLine: false as const, label }]),
        ...shownItems(shown)
          .flatMap((item) => practiceItems(item, textWidth, fontSize))
          .map((item, i) => ({ id: item.id, gap: fontSize * (i === 0 && label === null ? 1.1 : 0.4), isLine: true as const, item, index: number++ })),
      ]),
    ];
  }, [sections, fontSize, textWidth]);
  const typedSize = typedTabSize(sections, fontSize, textWidth);

  const heights = useRef(new Map<string, number>());
  const latest = useRef(items);
  const waiting = useRef<number | null>(null);
  const place = useCallback(() => {
    if (waiting.current !== null) return;
    waiting.current = requestAnimationFrame(() => {
      waiting.current = null;
      const next = stack(latest.current, heights.current);
      if (!next) return;
      scheduleOnUI(() => {
        'worklet';
        const before = lines.get();
        cancelAnimation(at);
        at.set(before.length > 0 ? samePlace(before, next, at.get()) : range(next).start);
        lines.set(next);
      });
    });
  }, [at, lines]);
  const onHeight = useCallback(
    (id: string, { nativeEvent }: LayoutChangeEvent) => {
      if (heights.current.get(id) === nativeEvent.layout.height) return;
      heights.current.set(id, nativeEvent.layout.height);
      place();
    },
    [place],
  );
  useEffect(() => {
    latest.current = items;
    place();
  }, [items, place]);
  useEffect(
    () => () => {
      if (waiting.current !== null) cancelAnimationFrame(waiting.current);
    },
    [],
  );

  const current = useDerivedValue(() => lineAt(lines.get(), at.get()));

  useAnimatedReaction(
    () => at.get() - guideAt.get(),
    (offset) => {
      if (!touching.get() && settling.get() <= 0) scrollTo(scroller, 0, offset, false);
    },
  );
  useAnimatedReaction(
    () => Math.floor(timeAt(lines.get(), at.get(), seconds.get()) + 0.001),
    (now, before) => {
      if (now !== before) scheduleOnRN(onPassed, now);
    },
  );

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const passed = Math.min(timeSincePreviousFrame ?? 0, LONGEST_FRAME_MS);
    if (touching.get()) return;
    if (settling.get() > 0) {
      settling.set(settling.get() - passed);
      return;
    }
    if (!moving.get() || jumping.get() || lines.get().length === 0) return;
    const next = advance(lines.get(), at.get(), passed / 1000, seconds.get());
    at.set(next);
    if (next >= range(lines.get()).end) {
      moving.set(false);
      scheduleOnRN(onEnd);
    }
  });

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      cancelAnimation(at);
      jumping.set(false);
      touching.set(true);
    },
    onEndDrag: () => {
      touching.set(false);
      settling.set(SETTLE_MS);
    },
    onScroll: ({ contentOffset }) => {
      // The app's own scrolling also ends up here, and has nothing to tell.
      if (!touching.get() && settling.get() <= 0) return;
      at.set(contentOffset.y + guideAt.get());
      if (!touching.get()) settling.set(SETTLE_MS);
    },
  });
  // A mouse wheel, in the browser preview, isn't a drag.
  const wheel = { onWheel: () => settling.set(SETTLE_MS) } as object;

  const jump = (to: number) => {
    'worklet';
    settling.set(0);
    jumping.set(true);
    at.set(withTiming(to, { duration: 300 }, () => jumping.set(false)));
  };
  const tap = Gesture.Tap().onEnd(({ y }, success) => {
    if (success && lines.get().length > 0) jump(landing(lines.get(), y));
  });

  useImperativeHandle(ref, () => {
    // Set from here, and not from a scheduled function, so that it always comes before the first frame of playing.
    const toStart = () => jump(range(lines.get()).start);
    return {
      toStart,
      prepare: () => {
        const { start, end } = range(lines.get());
        const y = at.get();
        // Above the first line there is nothing to play, and at the end the song starts again.
        if (y < start || y >= end) toStart();
        return y <= start + 1 || y >= end ? 'start' : 'middle';
      },
    };
  });

  const dot = useAnimatedStyle(() => ({
    transform: [{ translateY: timeAt(lines.get(), at.get(), 1) * Math.max(0, height - DOT) }],
  }));

  return (
    <View style={styles.window} onLayout={({ nativeEvent: { layout } }) => setWindow({ width: layout.width, height: layout.height })}>
      {height > 0 && (
        <>
          <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} {...wheel}>
            <GestureDetector gesture={tap}>
              {/* Room at both ends, so that the first and the last line can reach the guide. */}
              <View collapsable={false} style={[styles.page, { paddingBottom: height - guide }]}>
                <View style={[styles.head, { minHeight: guide }]} onLayout={(event) => onHeight(HEAD, event)}>{head}</View>
                {items.map((item) =>
                  item.isLine ? (
                    <PracticeLine key={item.id} item={item.item} index={item.index} current={current} fontSize={fontSize} typedSize={typedSize} naming={naming} gap={item.gap} onHeight={onHeight} />
                  ) : (
                    item.label !== null && (
                      <Text key={item.id} style={[styles.label, { marginTop: item.gap }]} onLayout={(event) => onHeight(item.id, event)}>{item.label}</Text>
                    )
                  ),
                )}
              </View>
            </GestureDetector>
          </Animated.ScrollView>
          <View pointerEvents="none" style={[styles.guide, { top: guide - 2 }]} />
          <View pointerEvents="none" style={styles.track}>
            <Animated.View style={[styles.dot, dot]} />
          </View>
        </>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  window: { flex: 1 },
  page: SIDES,
  head: { justifyContent: 'flex-end', paddingTop: 8 },
  label: { color: c.textSecondary, fontSize: 16, fontWeight: '700' },
  guide: { position: 'absolute', left: 0, width: 8, height: 4, borderRadius: 2, backgroundColor: c.accentText },
  track: { position: 'absolute', right: 3, top: 0, bottom: 0, width: 3, borderRadius: 2, backgroundColor: c.border },
  dot: { position: 'absolute', left: -3, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: c.accentText },
}));
