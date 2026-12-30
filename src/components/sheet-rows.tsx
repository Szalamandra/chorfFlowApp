import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type { ChordNaming } from '@/music/chord';
import { drawSheetRow, roundedNote, type SheetRow } from '@/music/sheet-layout';
import { growingSheetRows, type ShownSheet } from '@/song/sheet';
import { useColors } from '@/theme';

import { Note } from './note';
import { BarLight, type Lights } from './practice/light';

type Props = {
  shown: ShownSheet;
  naming: ChordNaming;
  width: number;
  fontSize: number;
  /** Draws only the rows up to this bar, see `useGrowing`. */
  until?: number | undefined;
};

/** Piano notes as sheet music, in rows that fit the width. */
export function SheetRows({ shown, naming, width, fontSize, until = Infinity }: Props) {
  const { piano, accidentals, sheet } = shown;
  const rowsUntil = useMemo(() => growingSheetRows({ piano, accidentals, sheet }, naming, width, fontSize), [piano, accidentals, sheet, naming, width, fontSize]);
  return (
    <View style={{ gap: fontSize * 0.5 }}>
      {rowsUntil(until).map((row) => (
        <SheetRowPicture key={row.id} row={row} />
      ))}
    </View>
  );
}

type RowProps = {
  row: SheetRow;
  /** The current bar lights up in practice mode. `index` is the number of this row on the page. */
  lit?: { index: number; lights: Lights } | undefined;
};

export const SheetRowPicture = memo(function SheetRowPicture({ row, lit }: RowProps) {
  const { text, textSecondary, accentText } = useColors();
  const { svg } = drawSheetRow(row, { ink: text, line: textSecondary, name: accentText });
  const [from, to] = [row.bars[0]?.number, row.bars.at(-1)?.number];
  const rounded = roundedNote(row);
  return (
    <View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={from === to ? `Sheet music, bar ${from}` : `Sheet music, bars ${from} to ${to}`}
        style={{ width: row.width * row.scale, height: row.height * row.scale }}>
        {lit && <BarLight index={lit.index} lights={lit.lights} bars={row.bars.map(({ x, width }) => ({ x: x * row.scale, width: width * row.scale }))} />}
        <View style={StyleSheet.absoluteFill}>
          <SvgXml xml={svg} width="100%" height="100%" />
        </View>
      </View>
      {rounded && <Note>{rounded}</Note>}
    </View>
  );
});
