import { useRouter } from 'expo-router';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Animated, Platform, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from 'zustand';

import { Chip } from '@/components/chip';
import { ChoiceRow } from '@/components/choice-row';
import { FixedText } from '@/components/fixed-text';
import { Note } from '@/components/note';
import { SongWaiting } from '@/components/problem';
import { rowTops, StepGrid, type GridBar, type GridChoice, type GridRow, type GridTap, type StepGridHandle } from '@/components/step-grid';
import { durationName, type StepSize } from '@/music/steps';
import { ticksPerMeasure, type PianoBlock, type TabBlock, type TimeSignature } from '@/song/schema';
import { openSong } from '@/storage/editor';
import type { LoadedSong } from '@/storage/use-song';
import { themed } from '@/theme';

import { BarStrip, type BarAction } from './bar-strip';
import { addLastBar, changeBar } from './blocks';
import { EditorHeader } from './editor-header';

type PageProps = {
  title: string;
  songId: string;
  state: LoadedSong;
  /** Undo can take away the whole block. */
  gone: string | null;
  /** The editor, when the song and the block are there. */
  children: ReactNode;
};

/** The page of an editor for one block of a song. */
export function BlockPage({ title, songId, state, gone, children }: PageProps) {
  const styles = useStyles();
  const router = useRouter();
  if (!children && !gone) return <SongWaiting title={title} state={state} />;
  return (
    <>
      <EditorHeader title={title} onDone={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/edit/[id]', params: { id: songId } }))} />
      {children || (
        <View style={styles.message}>
          <Note>{gone}</Note>
        </View>
      )}
    </>
  );
}

export type BarsEditorHandle = {
  /** Scrolls sideways when this time can't be seen. */
  showTime: (index: number, tick: number) => void;
  /** Scrolls down or up when the start of these rows can't be seen. */
  showRow: (row: number) => void;
};

type Props = {
  block: TabBlock | PianoBlock;
  rows: readonly GridRow[];
  rowHeight: number;
  /** Room for the names of the rows. */
  side: number;
  bars: readonly GridBar[];
  step: StepSize;
  onStep: (step: StepSize) => void;
  chosen: GridChoice | null;
  onTap: (tap: GridTap) => void;
  /** Goes to the start of a bar. */
  onBar: (barId: string) => void;
  /** Stands next to the step size. */
  beside?: ReactNode;
  /** What enters and changes the notes. */
  children: ReactNode;
  ref?: RefObject<BarsEditorHandle | null>;
};

/** The grid with its bars and step size. Guitar tabs and piano notes both use it. */
export function BarsEditor({ block, rows, rowHeight, side, bars, step, onStep, chosen, onTap, onBar, beside, children, ref }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const problem = useStore(openSong.store, (state) => state.problem);
  const { measures, timeSignature } = block;
  const grid = useRef<StepGridHandle>(null);
  const page = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const [scrolled] = useState(() => new Animated.Value(0));
  const view = useRef({ top: 0, height: 0 });
  useEffect(() => {
    const listener = scrolled.addListener(({ value }) => {
      view.current.top = value;
    });
    return () => scrolled.removeListener(listener);
  }, [scrolled]);
  useImperativeHandle(ref, () => ({
    showTime: (index, tick) => grid.current?.showTime(index, tick),
    showRow: (row) => {
      const top = rowTops(rows, rowHeight)[row] ?? 0;
      const hidden = top < view.current.top || top + 3 * rowHeight > view.current.top + view.current.height;
      // The name of the group stands above its first row.
      if (hidden) page.current?.scrollTo({ y: Math.max(0, top - rowHeight), animated: true });
    },
  }));
  const barIndex = measures.findIndex(({ id }) => id === chosen?.barId);

  const showBar = (barId: string, index: number) => {
    onBar(barId);
    grid.current?.showBar(index);
  };
  const addBar = () => {
    onBar(addLastBar(block.id));
    grid.current?.showNewBar(measures.length);
  };
  const onAction = (action: BarAction, barId: string) => {
    const next = changeBar(block, barId, action);
    if (next !== barId) onBar(next);
    if (action === 'copy' || action === 'add') grid.current?.showNewBar(barIndex + 1);
  };

  const steps = (
    <View style={styles.row}>
      <ChoiceRow
        label="Step"
        hideLabel
        value={step}
        onChange={onStep}
        options={[
          { value: 4, label: '1/4' },
          { value: 8, label: '1/8' },
          { value: 16, label: '1/16' },
        ]}
      />
      {beside}
    </View>
  );
  const strip = (
    <BarStrip
      bars={measures.map(({ id, notes }) => ({ id, empty: notes.length === 0 }))}
      chosenId={barIndex >= 0 ? (chosen?.barId ?? null) : null}
      onChoose={(barId) => showBar(barId, measures.findIndex(({ id }) => id === barId))}
      onAdd={addBar}
      onAction={onAction}
    />
  );

  return (
    <View style={[styles.page, { paddingLeft: left, paddingRight: right }, aside && styles.pageAside]}>
      <View style={styles.main}>
        {problem && <Note kind="danger">{problem}</Note>}
        {!aside && <View style={styles.inset}>{steps}</View>}
        <Animated.ScrollView
          ref={page}
          style={styles.scroll}
          scrollEventThrottle={16}
          onLayout={({ nativeEvent }) => {
            view.current.height = nativeEvent.layout.height;
          }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrolled } } }], { useNativeDriver: Platform.OS !== 'web' })}>
          <StepGrid
            ref={grid}
            rows={rows}
            rowHeight={rowHeight}
            side={side}
            bars={bars}
            barLength={ticksPerMeasure(timeSignature)}
            beats={timeSignature.beats}
            step={step}
            chosen={barIndex >= 0 ? chosen : null}
            onTap={onTap}
            scrolled={scrolled}
          />
        </Animated.ScrollView>
        {!aside && <View style={styles.inset}>{strip}</View>}
      </View>
      <View style={[styles.tools, aside ? styles.toolsAside : { paddingBottom: 10 + bottom }]}>
        {aside && steps}
        {aside && strip}
        {children}
      </View>
    </View>
  );
}

type LengthProps = { ticks: number; canShorten: boolean; canLengthen: boolean; onChange: (direction: -1 | 1) => void };

/** The length of the chosen notes, or of the next new one. */
export function LengthButtons({ ticks, canShorten, canLengthen, onChange }: LengthProps) {
  const styles = useStyles();
  return (
    <View style={styles.lengthRow}>
      <Chip label="−" hint="Shorter" disabled={!canShorten} onPress={() => onChange(-1)} />
      <FixedText style={styles.length} accessibilityLabel={`Length ${durationName(ticks)}`}>{durationName(ticks)}</FixedText>
      <Chip label="+" hint="Longer" disabled={!canLengthen} onPress={() => onChange(1)} />
    </View>
  );
}

/** What is chosen, or what to do first. */
export function PlaceText({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.place}>{children}</Text>;
}

const PARTS: Record<number, string> = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };

/** Such as "Bar 2, beat 3½". The half is halfway between beat 3 and beat 4. */
export function placeName({ measures, timeSignature }: { measures: readonly { id: string }[]; timeSignature: TimeSignature }, { barId, tick }: { barId: string; tick: number }): string {
  const beat = (tick * timeSignature.beats) / ticksPerMeasure(timeSignature);
  const part = PARTS[beat % 1];
  const number = Math.floor(beat) + 1;
  return `Bar ${measures.findIndex(({ id }) => id === barId) + 1}, ${part === undefined ? `after beat ${number}` : `beat ${number}${part}`}`;
}

const useStyles = themed((c) => ({
  message: { padding: 16 },
  page: { flex: 1 },
  pageAside: { flexDirection: 'row' },
  main: { flex: 1, gap: 10, paddingBottom: 12 },
  // Only as high as the grid, so that the bars stand right below it.
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inset: { paddingHorizontal: 16 },
  tools: { gap: 8, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  toolsAside: { width: 372, paddingBottom: 8, borderTopWidth: 0, borderLeftWidth: 1, borderLeftColor: c.border, justifyContent: 'center' },
  place: { color: c.textSecondary, fontSize: 14 },
  lengthRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  length: { color: c.text, fontSize: 17, fontWeight: '600', minWidth: 44, textAlign: 'center' },
}));
