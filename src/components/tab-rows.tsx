import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type { ChordNaming } from '@/music/chord';
import { drawTabRow, layoutTab, type TabRow } from '@/music/tab-layout';
import { stringNames, tuningNote } from '@/music/tunings';
import { firstRows } from '@/song/first-lines';
import type { TabBlock } from '@/song/schema';
import type { ShownLine } from '@/song/shown';
import { themed, useColors } from '@/theme';

import { BarLight, type Lights } from './practice/light';

/** The size of the fret numbers, compared with the words. */
export const FRET_SCALE = 0.75;

type Props = {
  tab: TabBlock;
  naming: ChordNaming;
  width: number;
  fontSize: number;
  /** Draws only the rows up to this bar, see `useGrowing`. */
  until?: number | undefined;
};

/** A guitar tab in rows that fit the width. */
export function TabRows({ tab, naming, width, fontSize, until = Infinity }: Props) {
  const rows = useMemo(() => layoutTab(tab, width, fontSize * FRET_SCALE), [tab, width, fontSize]);
  return (
    <View style={{ gap: fontSize * 0.5 }}>
      {firstRows(rows, until).map((row, i) => (
        <TabRowPicture key={row.id} row={row} tuning={tab.tuning} naming={naming} first={i === 0} />
      ))}
    </View>
  );
}

type RowProps = {
  row: TabRow;
  tuning: number[];
  naming: ChordNaming;
  /** The first row also names an unusual tuning. */
  first: boolean;
  /** The current bar lights up in practice mode. `index` is the number of this row on the page. */
  lit?: { index: number; lights: Lights } | undefined;
};

export const TabRowPicture = memo(function TabRowPicture({ row, tuning, naming, first, lit }: RowProps) {
  const styles = useStyles();
  const { text, textSecondary, accentText } = useColors();
  const { svg } = drawTabRow(row, stringNames(tuning, naming), { number: text, string: textSecondary, name: textSecondary, mark: accentText });
  const note = first ? tuningNote(tuning, naming) : null;
  const [from, to] = [row.bars[0]?.number, row.bars.at(-1)?.number];
  return (
    <View>
      {note && <Text style={styles.note}>{note}</Text>}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={from === to ? `Guitar tab, bar ${from}` : `Guitar tab, bars ${from} to ${to}`}
        style={{ width: row.width * row.scale, height: row.height * row.scale }}>
        {lit && <BarLight index={lit.index} lights={lit.lights} bars={row.bars.map(({ x, width }) => ({ x: x * row.scale, width: width * row.scale }))} />}
        <View style={StyleSheet.absoluteFill}>
          <SvgXml xml={svg} width="100%" height="100%" />
        </View>
      </View>
    </View>
  );
});

/** Lines of a tab typed as text. They never break, so that the strings stay below each other. */
export function TypedTab({ lines, size }: { lines: readonly ShownLine[]; size: number }) {
  const styles = useStyles();
  return (
    <View>
      {lines.map(({ id, text }) => (
        <Text key={id} allowFontScaling={false} numberOfLines={1} ellipsizeMode="clip" style={[styles.typed, { fontSize: size, lineHeight: size * 1.3 }]}>
          {text.replace(/ /g, '\u00A0')}
        </Text>
      ))}
    </View>
  );
}

const useStyles = themed((c) => ({
  note: { color: c.textSecondary, fontSize: 14, marginBottom: 4 },
  typed: { color: c.text, fontFamily: 'monospace' },
}));
