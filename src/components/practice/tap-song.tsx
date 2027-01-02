import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { ChordNaming } from '@/music/chord';
import { tappedLine, type LineBox } from '@/practice/scroll';
import type { Stop } from '@/practice/timeline';
import type { ShownSection } from '@/song/shown';

import { PageText, SIDES, usePage } from './page';

/** The next line stands at this part of the height. */
const GUIDE = 0.35;
const NOTHING = { lines: [] as LineBox[], stops: [] as Stop[] };

type Props = {
  sections: readonly ShownSection[];
  bpm: number | undefined;
  /** Shown above the first line. */
  head: ReactNode;
  fontSize: number;
  naming: ChordNaming;
  chordIds: ReadonlyMap<string, readonly string[]>;
  /** The ID of the line that comes next, which lights up, or null for the end of the song. */
  next: string | null;
  /** The chord that comes next, if it gets a tap of its own. */
  nextChord: string | null;
  /** The line that is being played. */
  playing: string | null;
  /** Remarks above some lines, by the ID of the line. */
  marks?: ReadonlyMap<string, string>;
  /** A line was tapped, at the time that the finger touched it. */
  onLine: (line: string, touched: number) => void;
};

const SHOW = { bars: false, chords: true };

/** The text of a song while its times are tapped. The next line comes to the same height each time. */
export function TapSong({ sections, bpm, head, fontSize, naming, chordIds, next, nextChord, playing, marks, onLine }: Props) {
  const [{ width, height }, setWindow] = useState({ width: 0, height: 0 });
  const guide = Math.round(height * GUIDE);
  const scroller = useRef<ScrollViewInstance>(null);
  const [placed, setPlaced] = useState(NOTHING);
  const onPlaced = useCallback((lines: LineBox[], stops: Stop[]) => setPlaced({ lines, stops }), []);
  const page = usePage({ sections, bpm, naming, fontSize, width: width - SIDES.paddingLeft - SIDES.paddingRight, ready: height > 0, onPlaced });

  const rowOf = (line: string | null) => (line === null ? -1 : placed.stops.findIndex(({ lines }) => lines.includes(line)));
  const [nextRow, playingRow] = [rowOf(next), rowOf(playing)];
  const current = useSharedValue(-1);
  const bright = useSharedValue(-1);
  const bar = useSharedValue(-1);
  const chord = useSharedValue<string | null>(null);
  useEffect(() => current.set(nextRow), [nextRow, current]);
  useEffect(() => bright.set(playingRow), [playingRow, bright]);
  useEffect(() => chord.set(nextChord), [nextChord, chord]);

  const top = placed.lines[nextRow]?.top;
  useEffect(() => {
    if (top !== undefined) scroller.current?.scrollTo({ y: top - guide, animated: true });
  }, [top, guide]);

  const touched = useSharedValue(0);
  const onTouch = useCallback(() => touched.set(performance.now()), [touched]);
  const onTap = useCallback(
    (y: number) => {
      const line = placed.stops[Math.max(0, tappedLine(placed.lines, y))]?.lines[0];
      if (line !== undefined) onLine(line, touched.get());
    },
    [placed, onLine, touched],
  );
  const tap = Gesture.Tap()
    .onBegin(() => scheduleOnRN(onTouch))
    .onEnd(({ y }, success) => {
      if (success) scheduleOnRN(onTap, y);
    });

  return (
    <View style={{ flex: 1 }} onLayout={({ nativeEvent: { layout } }) => setWindow({ width: layout.width, height: layout.height })}>
      {height > 0 && (
        <ScrollView ref={scroller} showsVerticalScrollIndicator={false}>
          <GestureDetector gesture={tap}>
            <View collapsable={false} style={[SIDES, { paddingBottom: height - guide }]}>
              <PageText page={page} head={head} headHeight={guide} naming={naming} lights={{ current, bar, chord }} show={SHOW} bright={bright} chordIds={chordIds} marks={marks} />
            </View>
          </GestureDetector>
        </ScrollView>
      )}
    </View>
  );
}
