import { memo } from 'react';
import { StyleSheet, Text, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import type { ChartRow } from '@/music/chart-layout';
import type { ChordNaming } from '@/music/chord';
import type { PianoRow } from '@/music/piano-layout';
import type { SheetRow } from '@/music/sheet-layout';
import type { TabRow } from '@/music/tab-layout';
import type { Accidentals } from '@/music/transpose';
import type { ShownItem } from '@/song/shown';
import { themed, useColors } from '@/theme';
import { dimmedOpacity } from '@/theme/colors';

import { ChartRowPicture } from '../chart-rows';
import { PianoRowPicture } from '../piano-rows';
import { SheetRowPicture } from '../sheet-rows';
import { SongLine } from '../song-line';
import { TabRowPicture, TypedTab } from '../tab-rows';
import type { Lights } from './light';

/** What lights up as one line. Guitar tabs, piano notes and chord charts have one for each row of bars. */
export type PracticeItem =
  | Exclude<ShownItem, { kind: 'tab' | 'piano' | 'chart' }>
  | { id: string; kind: 'tab row'; row: TabRow; tuning: number[]; first: boolean }
  | { id: string; kind: 'piano row'; row: PianoRow; accidentals: Accidentals }
  | { id: string; kind: 'sheet row'; row: SheetRow }
  | { id: string; kind: 'chart row'; row: ChartRow };

type Props = {
  item: PracticeItem;
  index: number;
  lights: Lights;
  /** What lights up besides the line. */
  show: { bars: boolean; chords: boolean };
  /** The number of another line that is as bright as the current one, without its glow. */
  bright?: SharedValue<number> | undefined;
  /** The IDs of the chords above the words. */
  chordIds: readonly string[] | undefined;
  fontSize: number;
  typedSize: number;
  naming: ChordNaming;
  /** A remark about the line, above it. */
  mark?: string | undefined;
  /** The empty space above the line. */
  gap: number;
  onHeight: (id: string, event: LayoutChangeEvent) => void;
};

/** A line that lights up at the reading guide. Remembered, so that playing never draws the text again. */
export const PracticeLine = memo(function PracticeLine({ item, index, lights, show, bright, chordIds, fontSize, typedSize, naming, mark, gap, onHeight }: Props) {
  const styles = useStyles();
  const dimmed = dimmedOpacity(useColors());
  const { current, chord } = lights;
  const text = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index || bright?.get() === index ? 1 : dimmed, { duration: 250 }) }));
  const glow = useAnimatedStyle(() => ({ opacity: withTiming(current.get() === index ? 1 : 0, { duration: 250 }) }));
  const lit = show.bars ? { index, lights, chords: show.chords } : undefined;
  return (
    <Animated.View style={{ marginTop: gap }} onLayout={(event) => onHeight(item.id, event)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.glow, glow]} />
      {mark !== undefined && <Text style={styles.mark}>{mark}</Text>}
      <Animated.View style={text}>
        {item.kind === 'words' && <SongLine text={item.line.text} chords={item.line.chords} fontSize={fontSize} light={show.chords && chordIds ? { ids: chordIds, chord } : undefined} />}
        {item.kind === 'typed' && <TypedTab lines={item.lines} size={typedSize} />}
        {item.kind === 'tab row' && <TabRowPicture row={item.row} tuning={item.tuning} naming={naming} first={item.first} lit={lit} />}
        {item.kind === 'chart row' && <ChartRowPicture row={item.row} lit={lit} />}
        {item.kind === 'piano row' && <PianoRowPicture row={item.row} accidentals={item.accidentals} naming={naming} lit={lit} />}
        {item.kind === 'sheet row' && <SheetRowPicture row={item.row} lit={lit} />}
      </Animated.View>
    </Animated.View>
  );
});

const useStyles = themed((c) => ({
  // Reaches a little past the words on every side.
  glow: { top: -4, bottom: -4, left: -10, right: -4, borderRadius: 14, backgroundColor: c.lit, boxShadow: `0 0 22px ${c.glow}` },
  mark: { color: c.accentText, fontSize: 13 },
}));
