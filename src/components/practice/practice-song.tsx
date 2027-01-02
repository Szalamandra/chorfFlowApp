import { useCallback, useEffect, useImperativeHandle, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import type { ChordNaming } from '@/music/chord';
import type { LineBox } from '@/practice/scroll';
import { sharesOf, type SongClock } from '@/practice/song-clock';
import { buildTimeline, leaps, lightAt, NO_TIMELINE, passAt, placeAt, repeatAt, repeatTimes, sameTime, tapTime, timeAt, type Stop } from '@/practice/timeline';
import type { ShownSection } from '@/song/shown';
import { themed, useColors } from '@/theme';

import { Icon } from '../icon';
import { PageText, SIDES, usePage } from './page';
import type { TextLink } from './text-link';

/** The reading guide stands at this part of the height. */
const GUIDE = 0.35;
/** After a finger or a wheel moved the text, playing waits until it has been still for this long. */
const SETTLE_MS = 150;
/** A longer pause between two frames counts as this, so the text never leaps ahead. Music doesn't wait, so real times allow more. */
const LONGEST_FRAME_MS = { height: 100, bars: 1000, taps: 1000 };
/** How fast the text moves to another place: after this time, about a third of the way is left. */
const GLIDE_MS = 90;
const DOT = 9;
const SKIP = 52;

/** The moment that a frame is for, by `Date.now()`. A busy phone draws it a little later. */
const momentOf = (timestamp: number) => {
  'worklet';
  const late = performance.now() - timestamp;
  return Date.now() - (late > 0 && late < 100 ? late : 0);
};

export type PracticeHandle = {
  /** Gets ready to play, and tells whether that is from the first line. */
  prepare: () => 'start' | 'middle';
  toStart: () => void;
};

type Props = {
  sections: readonly ShownSection[];
  bpm: number | undefined;
  /** Shown above the first line. */
  head: ReactNode;
  fontSize: number;
  naming: ChordNaming;
  /** The text moves while this is true. */
  running: boolean;
  /** Has to stay the same while nothing in it changes. */
  clock: SongClock;
  /** What lights up besides the line. Has to stay the same while nothing in it changes. */
  show: { bars: boolean; chords: boolean };
  /** The IDs of the chords above each line of words, by the ID of the line. */
  chordIds: ReadonlyMap<string, readonly string[]>;
  /** What sounds together with the text. */
  link: TextLink;
  onPassed: (seconds: number) => void;
  onEnd: () => void;
  ref: RefObject<PracticeHandle | null>;
};

/**
 * The text of a song, moving past a fixed reading guide.
 *
 * Everything follows from `time`. The place on the page wouldn't be enough, because it can't tell the first chorus
 * from the second. `slide` is how far the text still is from the place that belongs to the time: after a tap or at
 * a repeat, it gets smaller until the text has arrived. Both change on the thread that draws, so other work in the
 * app can't make the text stutter.
 */
export function PracticeSong({ sections, bpm, head, fontSize, naming, running, clock, show, chordIds, link, onPassed, onEnd, ref }: Props) {
  const styles = useStyles();
  const { accentText, onAccent } = useColors();
  const [{ width, height }, setWindow] = useState({ width: 0, height: 0 });
  const guide = Math.round(height * GUIDE);

  const scroller = useAnimatedRef<Animated.ScrollView>();
  const timeline = useSharedValue(NO_TIMELINE);
  const time = useSharedValue(0);
  const slide = useSharedValue(0);
  /** The text goes to its place, also when the song is paused. */
  const gliding = useSharedValue(false);
  const guideAt = useSharedValue(0);
  const moving = useSharedValue(false);
  const touching = useSharedValue(false);
  const settling = useSharedValue(0);
  /** The time when a finger began to move the text. */
  const grabbed = useSharedValue(0);
  /** The next repeat will be left out. */
  const skipping = useSharedValue(false);
  /** What sounds was told that the text moves. */
  const flowing = useSharedValue(false);
  /** The text waits until this moment, so that the first sound comes in time. */
  const startAt = useSharedValue(0);
  /** When it last heard from the text, in seconds of the song. */
  const told = useSharedValue(0);
  /** The same, by `Date.now()`. */
  const toldAt = useSharedValue(0);
  const sounding = useSharedValue(false);
  /** The button for it is there, and whether it was pressed. */
  const [offer, setOffer] = useState({ shown: false, chosen: false });

  useEffect(() => guideAt.set(guide), [guide, guideAt]);
  useEffect(() => moving.set(running), [running, moving]);
  const { on: soundOn, lead, every, behind, onTimeline, onFlow } = link;
  useEffect(() => {
    sounding.set(soundOn);
    flowing.set(false);
    // A new sound, or a new speed of the recording, begins with a start.
  }, [soundOn, onFlow, sounding, flowing]);

  const onPlaced = useCallback(
    (lines: LineBox[], stops: Stop[]) => {
      const next = buildTimeline({ clock: clock.clock, shares: sharesOf(clock, stops, lines), stops, lines, length: clock.length, repeats: clock.repeats });
      onTimeline(next, stops);
      scheduleOnUI(() => {
        'worklet';
        time.set(sameTime(timeline.get(), next, time.get()));
        timeline.set(next);
        told.set(-Infinity);
      });
    },
    [clock, time, timeline, told, onTimeline],
  );
  const page = usePage({ sections, bpm, naming, fontSize, width: width - SIDES.paddingLeft - SIDES.paddingRight, ready: height > 0, onPlaced });

  const current = useDerivedValue(() => {
    const { passes } = timeline.get();
    return passes[passAt(passes, time.get())]?.stop ?? -1;
  });
  const bar = useDerivedValue(() => (timeline.get().clock === 'height' ? -1 : lightAt(timeline.get(), time.get()).bar));
  const chord = useDerivedValue(() => (timeline.get().clock === 'height' ? null : lightAt(timeline.get(), time.get()).chord));

  useAnimatedReaction(
    () => placeAt(timeline.get(), time.get()) + slide.get() - guideAt.get(),
    (offset) => {
      if (!touching.get() && settling.get() <= 0) scrollTo(scroller, 0, offset, false);
    },
  );
  useAnimatedReaction(
    () => Math.floor(time.get() + 0.001),
    (now, before) => {
      if (now !== before) scheduleOnRN(onPassed, now);
    },
  );

  useAnimatedReaction(
    () => (repeatAt(timeline.get(), time.get()) < 0 ? 0 : skipping.get() ? 2 : 1),
    (now, before) => {
      if (now !== before) scheduleOnRN(setOffer, { shown: now > 0, chosen: now === 2 });
    },
  );

  /** Goes to another time. The text follows with a short movement. */
  const jump = (to: number) => {
    'worklet';
    slide.set(slide.get() + placeAt(timeline.get(), time.get()) - placeAt(timeline.get(), to));
    gliding.set(true);
    settling.set(0);
    skipping.set(false);
    time.set(to);
  };
  /** The same, and what sounds begins again. */
  const seek = (to: number) => {
    'worklet';
    flowing.set(false);
    jump(to);
  };
  const skip = () => {
    'worklet';
    const song = timeline.get();
    const { start, end } = repeatTimes(song, repeatAt(song, time.get()));
    if (time.get() >= start) jump(Math.min(end, song.length));
    // The line at the guide comes to its end first. A second tap takes it back.
    else skipping.set(!skipping.get());
  };

  const pauseSound = () => {
    'worklet';
    if (!flowing.get()) return;
    flowing.set(false);
    scheduleOnRN(onFlow, { kind: 'stop', time: 0, at: 0 });
  };

  useFrameCallback(({ timestamp, timeSincePreviousFrame }) => {
    let passed = timeSincePreviousFrame ?? 0;
    if (touching.get()) return pauseSound();
    if (settling.get() > 0) {
      pauseSound();
      settling.set(settling.get() - Math.min(passed, LONGEST_FRAME_MS.height));
      return;
    }
    const song = timeline.get();
    const plays = moving.get() && song.passes.length > 0;
    if (plays || gliding.get()) {
      const left = slide.get() * Math.exp(-passed / GLIDE_MS);
      slide.set(Math.abs(left) < 0.5 ? 0 : left);
      if (Math.abs(left) < 0.5) gliding.set(false);
    }
    if (!plays) return pauseSound();

    const now = time.get();
    if (sounding.get()) {
      const moment = momentOf(timestamp);
      if (!flowing.get()) {
        flowing.set(true);
        startAt.set(moment + lead.get());
        told.set(now);
        toldAt.set(moment);
        scheduleOnRN(onFlow, { kind: 'start', time: now, at: startAt.get() });
        // Text that waits doesn't move, but has to ask for how long.
      } else if (moment > startAt.get() && (Math.abs(now - told.get()) >= every || (behind.get() !== 0 && moment - toldAt.get() >= every * 1000))) {
        told.set(now);
        toldAt.set(moment);
        // The time still is that of the frame before.
        scheduleOnRN(onFlow, { kind: 'move', time: now, at: moment - passed });
      }
      if (moment <= startAt.get()) return;
      passed = Math.min(passed, moment - startAt.get());
      // The text stands still until the sound has caught up, or goes twice as fast until it has.
      const late = Math.max(-passed, Math.min(passed, behind.get() * 1000));
      behind.set(behind.get() - late / 1000);
      passed += late;
    }
    let next = now + Math.min(passed, LONGEST_FRAME_MS[song.clock]) / 1000;
    if (skipping.get()) {
      const { start, end } = repeatTimes(song, repeatAt(song, now));
      if (next >= start) {
        skipping.set(false);
        next += end - start;
      }
    }
    next = Math.min(song.length, next);
    if (leaps(song, now, next)) slide.set(slide.get() + placeAt(song, now) - placeAt(song, next));
    time.set(next);
    if (next >= song.length - 1e-6) {
      moving.set(false);
      scheduleOnRN(onEnd);
    }
  });

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      gliding.set(false);
      skipping.set(false);
      grabbed.set(time.get());
      touching.set(true);
    },
    onEndDrag: () => {
      touching.set(false);
      settling.set(SETTLE_MS);
    },
    onScroll: ({ contentOffset }) => {
      // The app's own scrolling also ends up here, and has nothing to tell.
      if (!touching.get() && settling.get() <= 0) return;
      const y = contentOffset.y + guideAt.get();
      const now = timeAt(timeline.get(), y, grabbed.get());
      time.set(now);
      // Above the first line, the text stays where the finger left it until the song plays.
      slide.set(y - placeAt(timeline.get(), now));
      if (!touching.get()) settling.set(SETTLE_MS);
    },
  });
  // A mouse wheel, in the browser preview, isn't a drag.
  const wheel = {
    onWheel: () => {
      if (settling.get() <= 0) grabbed.set(time.get());
      gliding.set(false);
      settling.set(SETTLE_MS);
    },
  } as object;

  const tap = Gesture.Tap().onEnd(({ x, y }, success) => {
    if (success && timeline.get().passes.length > 0) seek(tapTime(timeline.get(), x - SIDES.paddingLeft, y, time.get()));
  });

  // Set from here, and not from a scheduled function, so that it always comes before the first frame of playing.
  useImperativeHandle(ref, () => ({
    toStart: () => seek(0),
    prepare: () => {
      const now = time.get();
      const ended = now >= timeline.get().length - 1e-6;
      if (ended) seek(0);
      return ended || now < 0.05 ? 'start' : 'middle';
    },
  }));

  const dot = useAnimatedStyle(() => ({
    transform: [{ translateY: (time.get() / (timeline.get().length || 1)) * Math.max(0, height - DOT) }],
  }));

  return (
    <View style={styles.window} onLayout={({ nativeEvent: { layout } }) => setWindow({ width: layout.width, height: layout.height })}>
      {height > 0 && (
        <>
          <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} {...wheel}>
            <GestureDetector gesture={tap}>
              {/* Room at both ends, so that the first and the last line can reach the guide. */}
              <View collapsable={false} style={[SIDES, { paddingBottom: height - guide }]}>
                <PageText page={page} head={head} headHeight={guide} naming={naming} lights={{ current, bar, chord }} show={show} chordIds={chordIds} />
              </View>
            </GestureDetector>
          </Animated.ScrollView>
          <View pointerEvents="none" style={[styles.guide, { top: guide - 2 }]} />
          <View pointerEvents="none" style={styles.track}>
            <Animated.View style={[styles.dot, dot]} />
          </View>
          {offer.shown && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip the repeat"
              accessibilityState={{ selected: offer.chosen }}
              onPress={() => scheduleOnUI(skip)}
              style={[styles.skip, { top: Math.max(4, guide - SKIP - fontSize * 2) }, offer.chosen && styles.skipChosen]}>
              <Icon name="skip" size={28} color={offer.chosen ? onAccent : accentText} />
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  window: { flex: 1 },
  guide: { position: 'absolute', left: 0, width: 8, height: 4, borderRadius: 2, backgroundColor: c.accentText },
  // Above the line at the guide, where the words have already been sung.
  skip: { position: 'absolute', right: 14, width: SKIP, height: SKIP, borderRadius: SKIP / 2, borderWidth: 1, borderColor: c.accentText, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  skipChosen: { backgroundColor: c.accent },
  track: { position: 'absolute', right: 3, top: 0, bottom: 0, width: 3, borderRadius: 2, backgroundColor: c.border },
  dot: { position: 'absolute', left: -3, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: c.accentText },
}));
