import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { formatNote, type ChordNaming } from '@/music/chord';
import type { ChordNotes } from '@/music/chord-notes';
import { describeShape, drawGuitar, drawPiano, pianoKeys, type Drawing } from '@/music/diagrams';
import type { GuitarShape } from '@/music/guitar-shapes';
import { themed, useColors } from '@/theme';
import { instrumentColors } from '@/theme/colors';

function Picture({ drawing: { svg, ratio }, width, label }: { drawing: Drawing; width: number; label: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, maxWidth: '100%', aspectRatio: ratio }}>
      <SvgXml xml={svg} width="100%" height="100%" />
    </View>
  );
}

export function GuitarDiagram({ shape, width, small }: { shape: GuitarShape; width: number; small?: boolean }) {
  const { text } = useColors();
  return <Picture drawing={drawGuitar(shape, { ...instrumentColors, ink: text }, small)} width={width} label={describeShape(shape)} />;
}

type PianoProps = {
  notes: ChordNotes;
  naming: ChordNaming;
  /** The width of one white key, so chords over two octaves get a wider keyboard. */
  keyWidth: number;
  /** Puts the names of the notes below the keyboard instead of on its keys. */
  small?: boolean;
};

export function PianoDiagram({ notes, naming, keyWidth, small }: PianoProps) {
  const styles = useStyles();
  const { text } = useColors();
  const keys = pianoKeys(notes).map(({ midi, name }) => ({ midi, name: formatNote(name, naming) }));
  const drawing = drawPiano(keys, { ...instrumentColors, ink: text }, small);
  const names = keys.map(({ name }) => name).join(', ');
  return (
    <>
      <Picture drawing={drawing} width={drawing.ratio * 120 * (keyWidth / 28)} label={`Keys from low to high: ${names}`} />
      {small && <Text style={styles.names}>{names}</Text>}
    </>
  );
}

const useStyles = themed((c) => ({
  names: { color: c.textSecondary, fontSize: 13 },
}));
