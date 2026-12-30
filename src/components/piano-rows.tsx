import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type { ChordNaming } from '@/music/chord';
import { noteName } from '@/music/note-names';
import { drawPianoRow, layoutPiano, type PianoRow } from '@/music/piano-layout';
import type { Accidentals } from '@/music/transpose';
import { firstRows } from '@/song/first-lines';
import type { PianoBlock } from '@/song/schema';
import { useColors } from '@/theme';

import { BarLight, type Lights } from './practice/light';

/** The size of the names, compared with the words. */
export const NOTE_SCALE = 0.75;

type Props = {
  /** In the key on the screen. */
  piano: PianoBlock;
  accidentals: Accidentals;
  naming: ChordNaming;
  width: number;
  fontSize: number;
  /** Draws only the rows up to this bar, see `useGrowing`. */
  until?: number | undefined;
};

/** Piano notes in rows that fit the width, with a line for each pitch that is used. */
export function PianoRows({ piano, accidentals, naming, width, fontSize, until = Infinity }: Props) {
  const rows = useMemo(() => layoutPiano(piano, { width, size: fontSize * NOTE_SCALE, pitches: 'used' }), [piano, width, fontSize]);
  return (
    <View style={{ gap: fontSize * 0.5 }}>
      {firstRows(rows, until).map((row) => (
        <PianoRowPicture key={row.id} row={row} accidentals={accidentals} naming={naming} />
      ))}
    </View>
  );
}

type RowProps = {
  row: PianoRow;
  accidentals: Accidentals;
  naming: ChordNaming;
  /** The current bar lights up in practice mode. `index` is the number of this row on the page. */
  lit?: { index: number; lights: Lights } | undefined;
};

export const PianoRowPicture = memo(function PianoRowPicture({ row, accidentals, naming, lit }: RowProps) {
  const { text, textSecondary, accent, accentText, onAccent, border } = useColors();
  const { svg } = drawPianoRow(row, (midi) => noteName(midi, accidentals, naming), {
    right: accent,
    onRight: onAccent,
    left: accentText,
    onLeft: text,
    name: textSecondary,
    line: textSecondary,
    thin: border,
    shade: border,
  });
  const [from, to] = [row.bars[0]?.number, row.bars.at(-1)?.number];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={from === to ? `Piano notes, bar ${from}` : `Piano notes, bars ${from} to ${to}`}
      style={{ width: row.width * row.scale, height: row.height * row.scale }}>
      {lit && <BarLight index={lit.index} lights={lit.lights} bars={row.bars.map(({ x, width }) => ({ x: x * row.scale, width: width * row.scale }))} />}
      <View style={StyleSheet.absoluteFill}>
        <SvgXml xml={svg} width="100%" height="100%" />
      </View>
    </View>
  );
});
