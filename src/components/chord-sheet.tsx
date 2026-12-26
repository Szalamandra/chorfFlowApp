import { useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { formatChord, formatNote, type ChordNaming } from '@/music/chord';
import { chordNotes } from '@/music/chord-notes';
import { guitarShapes } from '@/music/guitar-shapes';
import type { Instrument } from '@/settings/prefs';
import type { Chord } from '@/song/schema';
import { themed } from '@/theme';

import { Button } from './button';
import { ChoiceRow } from './choice-row';
import { GuitarDiagram, PianoDiagram } from './chord-diagram';
import { Note } from './note';
import { Sheet } from './sheet';

type Props = {
  /** As shown on the page, so already in the chosen key. */
  chord: Chord;
  naming: ChordNaming;
  instrument: Instrument;
  capo: number;
  onInstrument: (instrument: Instrument) => void;
  onClose: () => void;
};

/** How to play one chord on the guitar or the piano. */
export function ChordSheet({ chord, naming, instrument, capo, onInstrument, onClose }: Props) {
  const name = formatChord(chord, naming);
  const known = chordNotes(chord);
  return (
    <Sheet title={name} onClose={onClose}>
      <ChoiceRow
        label="Instrument in this panel"
        hideLabel
        value={instrument}
        onChange={onInstrument}
        options={[
          { value: 'guitar', label: 'Guitar' },
          { value: 'piano', label: 'Piano' },
        ]}
      />
      {known ? (
        <>
          <Note>
            {`Notes: ${known.notes.map((note) => formatNote(note, naming)).join(', ')}`}
            {known.bass ? `. Lowest note: ${formatNote(known.bass, naming)}` : ''}
          </Note>
          {instrument === 'piano' ? (
            <Centred>
              <PianoDiagram notes={known} naming={naming} keyWidth={36} />
            </Centred>
          ) : (
            // A new chord starts at its first shape again.
            <GuitarShapes key={name} chord={chord} naming={naming} capo={capo} />
          )}
          {instrument === 'piano' && capo > 0 && <Note>{`This is how the chord sounds with the guitar's capo on fret ${capo}.`}</Note>}
        </>
      ) : (
        <Note>{`ChordFlow isn't sure which notes ${name} has, so it can't show it.`}</Note>
      )}
    </Sheet>
  );
}

function Centred({ children }: { children: React.ReactNode }) {
  return <View style={{ alignItems: 'center', paddingVertical: 12 }}>{children}</View>;
}

function GuitarShapes({ chord, naming, capo }: { chord: Chord; naming: ChordNaming; capo: number }) {
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const withoutBass: Chord = 'text' in chord ? chord : { root: chord.root, suffix: chord.suffix };
  const exact = guitarShapes(chord);
  const shapes = exact.length > 0 ? exact : guitarShapes(withoutBass);
  const shape = shapes[index];
  const name = formatChord(chord, naming);

  if (!shape) return <Note>{`ChordFlow has no checked shape for ${name}.`}</Note>;
  return (
    <>
      {exact.length === 0 && 'bass' in chord && chord.bass && (
        <Note kind="warning">
          {`ChordFlow has no checked shape for ${name}. This is ${formatChord(withoutBass, naming)}, without the ${formatNote(chord.bass, naming)} as lowest note.`}
        </Note>
      )}
      <Centred>
        <GuitarDiagram shape={shape} width={height < 500 ? 140 : 230} />
      </Centred>
      {shapes.length > 1 && (
        <View style={styles.pager}>
          <Button label="‹" hint="Previous shape" disabled={index === 0} onPress={() => setIndex(index - 1)} />
          <Text style={styles.count}>{`Shape ${index + 1} of ${shapes.length}`}</Text>
          <Button label="›" hint="Next shape" disabled={index === shapes.length - 1} onPress={() => setIndex(index + 1)} />
        </View>
      )}
      {capo > 0 && <Note>{`Frets are counted from the capo on fret ${capo}.`}</Note>}
    </>
  );
}

const useStyles = themed((c) => ({
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  count: { color: c.text, fontSize: 16, minWidth: 110, textAlign: 'center' },
}));
