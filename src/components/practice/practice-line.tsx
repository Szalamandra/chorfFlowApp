import { memo } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import type { ChordNaming } from '@/music/chord';
import type { TabRow } from '@/music/tab-layout';
import type { ShownItem } from '@/song/shown';
import { themed, useColors } from '@/theme';
import { dimmedOpacity } from '@/theme/colors';

import { SongLine } from '../song-line';
import { TabRowPicture, TypedTab } from '../tab-rows';

/** What lights up as one line. A guitar tab has one for each of its rows. */
export type PracticeItem = Exclude<ShownItem, { kind: 'tab' }> | { id: string; kind: 'row'; row: TabRow; tuning: number[]; first: boolean };

type Props = {
  item: PracticeItem;
  index: number;
  /** The number of the line at the reading guide. */
  current: SharedValue<number>;
  fontSize: number;
  typedSize: number;
  naming: ChordNaming;
  /** The empty space above the line. */
  gap: number;
  onHeight: (id: string, event: LayoutChangeEvent) => void;
};

/** A line that lights up at the reading guide. Remembered, so that playing never draws the text again. */
export const PracticeLine = memo(function PracticeLine({ item, index, current, fontSize, typedSize, naming, gap, onHeight }: Props) {
  const styles = useStyles();
  const dimmed = dimmedOpacity(useColors());
  const text = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index ? 1 : dimmed, { duration: 250 }) }));
  const glow = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index ? 1 : 0, { duration: 250 }) }));
  return (
    <Animated.View style={{ marginTop: gap }} onLayout={(event) => onHeight(item.id, event)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.glow, glow]} />
      <Animated.View style={text}>
        {item.kind === 'words' && <SongLine text={item.line.text} chords={item.line.chords} fontSize={fontSize} />}
        {item.kind === 'typed' && <TypedTab lines={item.lines} size={typedSize} />}
        {item.kind === 'row' && <TabRowPicture row={item.row} tuning={item.tuning} naming={naming} first={item.first} />}
      </Animated.View>
    </Animated.View>
  );
});

const useStyles = themed((c) => ({
  // Reaches a little past the words on every side.
  glow: { top: -4, bottom: -4, left: -10, right: -4, borderRadius: 14, backgroundColor: c.lit, boxShadow: `0 0 22px ${c.glow}` },
}));
