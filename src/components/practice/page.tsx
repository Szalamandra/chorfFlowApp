import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { layoutChart, type ChartRow } from '@/music/chart-layout';
import type { ChordNaming } from '@/music/chord';
import { layoutPiano } from '@/music/piano-layout';
import { layoutTab } from '@/music/tab-layout';
import { stack, usualHeight, type LineBox } from '@/practice/scroll';
import { barsOf, itemSeconds, linesOf } from '@/practice/song-clock';
import type { Stop } from '@/practice/timeline';
import { ticksPerMeasure } from '@/song/schema';
import { isSheet, sheetRows } from '@/song/sheet';
import { shownItems, typedTabSize, type ShownItem, type ShownSection } from '@/song/shown';
import { themed } from '@/theme';

import { CHART_SCALE } from '../chart-rows';
import { NOTE_SCALE } from '../piano-rows';
import { FRET_SCALE } from '../tab-rows';
import { FIRST_LINES } from '../use-growing';
import type { Lights } from './light';
import { PracticeLine, type PracticeItem } from './practice-line';

/** Lines that are drawn at a time. Short enough for a tap in between to feel immediate. */
const STEP = 12;
const HEAD = 'head';
/** The room beside the text. */
export const SIDES = { paddingLeft: 22, paddingRight: 18 };

type PageLine = { item: PracticeItem; stop: Stop };

/** The chords of a row of a chart, with their place in it from 0 to 1. */
function rowChords({ bars }: ChartRow, item: Extract<ShownItem, { kind: 'chart' }>): Stop['chords'] {
  const { timeSignature, measures } = item.chart;
  const length = ticksPerMeasure(timeSignature);
  return bars.flatMap((bar, i) => {
    const chords = measures.find(({ id }) => id === bar.id)?.chords ?? [];
    return chords.toSorted((a, b) => a.tick - b.tick).map(({ id, tick }) => ({ id, at: (i + tick / length) / bars.length }));
  });
}

function pageLines(item: ShownItem, width: number, fontSize: number, bpm: number | undefined, naming: ChordNaming): PageLine[] {
  const seconds = itemSeconds(item, bpm);
  const count = barsOf(item)?.measures.length ?? 0;
  const row = (id: string, bars: readonly { x: number }[], scale: number, chords: Stop['chords'] = []): Stop => ({
    id,
    lines: linesOf(item),
    weight: (seconds * bars.length) / count,
    bars: bars.map(({ x }) => x * scale),
    chords,
  });
  if (item.kind === 'piano' && isSheet(item))
    return sheetRows(item, naming, width, fontSize).map((line) => ({ item: { id: line.id, kind: 'sheet row', row: line }, stop: row(line.id, line.bars, line.scale) }));
  if (item.kind === 'piano')
    return layoutPiano(item.piano, { width, size: fontSize * NOTE_SCALE, pitches: 'used' }).map((line) => ({
      item: { id: line.id, kind: 'piano row', row: line, accidentals: item.accidentals },
      stop: row(line.id, line.bars, line.scale),
    }));
  if (item.kind === 'chart')
    return layoutChart(item.chart, width, fontSize * CHART_SCALE).map((line) => ({
      item: { id: line.id, kind: 'chart row', row: line },
      stop: row(line.id, line.bars, 1, rowChords(line, item)),
    }));
  if (item.kind === 'tab')
    return layoutTab(item.tab, width, fontSize * FRET_SCALE).map((line, i) => ({
      item: { id: line.id, kind: 'tab row', row: line, tuning: item.tab.tuning, first: i === 0 },
      stop: row(line.id, line.bars, line.scale),
    }));
  return [{ item, stop: { id: item.id, lines: linesOf(item), weight: seconds, bars: [], chords: [] } }];
}

type Options = {
  sections: readonly ShownSection[];
  bpm: number | undefined;
  naming: ChordNaming;
  fontSize: number;
  /** The width of the text. */
  width: number;
  /** The window has a size, so drawing can begin. */
  ready: boolean;
  /** Called whenever the lines have new places. Has to stay the same function while nothing changes for it. */
  onPlaced: (lines: LineBox[], stops: Stop[]) => void;
};

/** The heading, labels and lines of a song from top to bottom, and where they are on the page. */
export function usePage({ sections, bpm, naming, fontSize, width, ready, onPlaced }: Options) {
  // The places follow from the heights, because the browser preview reports when something gets another size,
  // but not when it only moves.
  const items = useMemo(() => {
    let number = 0;
    return [
      { id: HEAD, gap: 0, isLine: false as const, label: null },
      ...sections.flatMap(({ id, label, lines: shown }) => [
        ...(label === null ? [] : [{ id: `label ${id}`, gap: fontSize * 1.1, isLine: false as const, label }]),
        ...shownItems(shown)
          .flatMap((item) => pageLines(item, width, fontSize, bpm, naming))
          .map((line, i) => ({ id: line.item.id, gap: fontSize * (i === 0 && label === null ? 1.1 : 0.4), isLine: true as const, ...line, index: number++ })),
      ]),
    ];
  }, [sections, bpm, fontSize, width, naming]);

  // A long song would take seconds to draw. The first lines come at once, and the others in steps right after them.
  const [drawn, setDrawn] = useState(FIRST_LINES);
  useEffect(() => {
    if (!ready || drawn >= items.length) return;
    const timer = setTimeout(() => setDrawn(drawn + STEP), 30);
    return () => clearTimeout(timer);
  }, [ready, drawn, items.length]);

  const heights = useRef(new Map<string, number>());
  const latest = useRef({ items, onPlaced });
  const waiting = useRef<number | null>(null);
  const place = useCallback(() => {
    if (waiting.current !== null) return;
    waiting.current = requestAnimationFrame(() => {
      waiting.current = null;
      const now = latest.current;
      const lines = stack(now.items, heights.current, usualHeight(now.items, heights.current, FIRST_LINES));
      if (lines) now.onPlaced(lines, now.items.flatMap((item) => (item.isLine ? [item.stop] : [])));
    });
  }, []);
  const onHeight = useCallback(
    (id: string, { nativeEvent }: LayoutChangeEvent) => {
      if (heights.current.get(id) === nativeEvent.layout.height) return;
      heights.current.set(id, nativeEvent.layout.height);
      place();
    },
    [place],
  );
  useEffect(() => {
    latest.current = { items, onPlaced };
    place();
  }, [items, onPlaced, place]);
  useEffect(
    () => () => {
      if (waiting.current !== null) cancelAnimationFrame(waiting.current);
    },
    [],
  );

  return { items, drawn, typedSize: typedTabSize(sections, fontSize, width), fontSize, onHeight };
}

type Props = {
  page: ReturnType<typeof usePage>;
  /** Shown above the first line. */
  head: ReactNode;
  headHeight: number;
  naming: ChordNaming;
  lights: Lights;
  /** What lights up besides the line. Has to stay the same while nothing in it changes. */
  show: { bars: boolean; chords: boolean };
  bright?: SharedValue<number>;
  /** The IDs of the chords above each line of words, by the ID of the line. */
  chordIds: ReadonlyMap<string, readonly string[]>;
  /** Remarks above some lines, by the ID of the line. */
  marks?: ReadonlyMap<string, string> | undefined;
};

export function PageText({ page, head, headHeight, chordIds, marks, ...rest }: Props) {
  const styles = useStyles();
  const { items, drawn, typedSize, fontSize, onHeight } = page;
  return (
    <>
      <View style={[styles.head, { minHeight: headHeight }]} onLayout={(event) => onHeight(HEAD, event)}>{head}</View>
      {items.slice(0, drawn).map((item) =>
        item.isLine ? (
          <PracticeLine key={item.id} item={item.item} index={item.index} fontSize={fontSize} typedSize={typedSize} gap={item.gap} onHeight={onHeight} chordIds={chordIds.get(item.id)} mark={marks?.get(item.id)} {...rest} />
        ) : (
          item.label !== null && (
            <Text key={item.id} style={[styles.label, { marginTop: item.gap }]} onLayout={(event) => onHeight(item.id, event)}>{item.label}</Text>
          )
        ),
      )}
    </>
  );
}

const useStyles = themed((c) => ({
  head: { justifyContent: 'flex-end', paddingTop: 8 },
  label: { color: c.textSecondary, fontSize: 16, fontWeight: '700' },
}));
