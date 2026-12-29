import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { parse, SvgAst, type XmlAST } from 'react-native-svg';

import { drawChartRow, layoutChart, type ChartRow, type NamedChart } from '@/music/chart-layout';
import { unescapeXml } from '@/music/escape';
import { themed, useColors } from '@/theme';

import { BarLight, ChordLight, type Lights } from './practice/light';

/** The size of the chord names in a chart, compared with the words. */
export const CHART_SCALE = 0.95;
/** The space between two rows, compared with the words. */
export const CHART_GAP = 0.5;

/** The SVG reader keeps "&amp;" as it stands, so a name with such a sign would look wrong. */
function decode(node: XmlAST): XmlAST {
  node.children = node.children.map((child) => (typeof child === 'string' ? unescapeXml(child) : decode(child)));
  return node;
}

type TapProps = {
  /** Called with the key of the chord that was tapped, or else its name. */
  onChord?: ((key: string) => void) | undefined;
  /** The keys that can be tapped. Marks such as "N.C." are left out. */
  tappable?: { has: (name: string) => boolean } | undefined;
};

/** A chord chart in rows that fit the width. */
export function ChartRows({ chart, width, fontSize, ...taps }: TapProps & { chart: NamedChart; width: number; fontSize: number }) {
  const rows = useMemo(() => layoutChart(chart, width, fontSize * CHART_SCALE), [chart, width, fontSize]);
  return (
    <View style={{ gap: fontSize * CHART_GAP }}>
      {rows.map((row) => (
        <ChartRowPicture key={row.id} row={row} {...taps} />
      ))}
    </View>
  );
}

const describeBar = ({ number, repeats, chords }: ChartRow['bars'][number]) =>
  `Bar ${number}: ${repeats ? 'the same again' : chords.map(({ name, beat }) => (beat ? `${name} on ${beat}` : name)).join(', ') || 'empty'}`;

type RowProps = TapProps & {
  row: ChartRow;
  /** Makes whole bars tappable instead of chords, for editing. */
  onBar?: (barId: string) => void;
  chosenBar?: string | null;
  /** What lights up in practice mode. `index` is the number of this row on the page. */
  lit?: { index: number; lights: Lights; chords: boolean } | undefined;
};

export const ChartRowPicture = memo(function ChartRowPicture({ row, onChord, tappable, onBar, chosenBar = null, lit }: RowProps) {
  const styles = useStyles();
  const { accentText, textSecondary } = useColors();
  const { svg } = drawChartRow(row, { chord: accentText, line: textSecondary, mark: textSecondary });
  const ast = useMemo(() => parse(svg, decode), [svg]);
  const chosen = row.bars.find(({ id }) => id === chosenBar);
  const tapsChords = !onBar && onChord !== undefined;
  return (
    <View
      accessible={!onBar && !tapsChords}
      accessibilityRole="image"
      accessibilityLabel={row.bars.map(describeBar).join('. ')}
      style={{ width: row.width, height: row.height }}>
      {chosen && <View style={[styles.chosen, { top: row.top, left: chosen.x, width: chosen.width }]} />}
      {lit && <BarLight index={lit.index} lights={lit.lights} bars={row.bars} top={row.top} />}
      {lit?.chords &&
        row.bars.flatMap(({ chords }) =>
          chords.map(({ id, x, width }) => (
            <ChordLight key={id} id={id} chord={lit.lights.chord} style={{ left: x - row.size * 0.2, width: width + row.size * 0.4, height: row.size * 1.4, bottom: row.size * 0.25 }} />
          )),
        )}
      <View style={StyleSheet.absoluteFill}>
        <SvgAst ast={ast} override={{ width: '100%', height: '100%' }} />
      </View>
      {onBar &&
        row.bars.map((bar) => (
          <Pressable
            key={bar.id}
            accessibilityRole="button"
            accessibilityLabel={describeBar(bar)}
            accessibilityState={{ selected: bar.id === chosenBar }}
            style={[styles.tap, { left: bar.x, width: bar.width }]}
            onPress={() => onBar(bar.id)}
          />
        ))}
      {tapsChords &&
        row.bars.flatMap((bar) =>
          bar.chords.map(({ id, name, key = name, x }, i) => {
            // A chord also has the time until the next one.
            const end = bar.chords[i + 1]?.x ?? bar.x + bar.width;
            const start = i === 0 ? Math.max(bar.x, x - row.size) : x;
            if (!tappable?.has(key)) return null;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`Chord ${name}, bar ${bar.number}`}
                style={[styles.tap, { left: start, width: end - start }]}
                onPress={() => onChord(key)}
              />
            );
          }),
        )}
    </View>
  );
});

const useStyles = themed((c) => ({
  // Reaches a little past the row, so that a finger hits it easily.
  tap: { position: 'absolute', top: -4, bottom: -4 },
  chosen: { position: 'absolute', bottom: 0, backgroundColor: c.surfaceRaised, borderRadius: 6, borderWidth: 1, borderColor: c.accentText },
}));
