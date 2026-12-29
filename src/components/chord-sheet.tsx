import { Text, useWindowDimensions, View } from 'react-native';

import { formatChord, formatNote, type ChordNaming } from '@/music/chord';
import { chordNotes } from '@/music/chord-notes';
import type { PianoRange } from '@/music/diagrams';
import { guitarShapes, type GuitarShape } from '@/music/guitar-shapes';
import { aboveRoot, chordKey, guitarVoicing, lowestNotes } from '@/music/inversions';
import type { Inversion, SongViewPrefs } from '@/settings/prefs';
import type { ShownChord } from '@/song/shown';
import { themed } from '@/theme';

import { Button } from './button';
import { Chip } from './chip';
import { ChoiceRow } from './choice-row';
import { GuitarDiagram, PianoDiagram } from './chord-diagram';
import { InversionSwitches } from './inversion-switches';
import { Note } from './note';
import { Sheet } from './sheet';

type Props = {
  chord: ShownChord;
  /** The part of the piano to show, when the chords stand close together. */
  range: PianoRange | undefined;
  view: SongViewPrefs;
  naming: ChordNaming;
  capo: number;
  onChange: (view: SongViewPrefs) => void;
  onClose: () => void;
};

/** How to play one chord on the guitar or the piano. What is chosen here is remembered for the song. */
export function ChordSheet({ chord, range, view, naming, capo, onChange, onClose }: Props) {
  const styles = useStyles();
  const { instrument, inversions } = view;
  const { stored, shown, name } = chord;
  const { guitar, piano } = chord.voicing();
  const known = chordNotes(shown);
  const notes = lowestNotes(shown);
  const lowest = guitar?.lowest ?? piano?.[0]?.name;
  const missing = instrument === 'guitar' ? notes.filter((note) => guitarShapes(shown, note).length === 0) : [];

  const key = chordKey(stored);
  const { [key]: choice, ...others } = inversions[instrument];
  const keep = (next: Inversion | null) => onChange({ ...view, inversions: { ...inversions, [instrument]: next ? { ...others, [key]: next } : others } });
  // A choice of what is shown anyway isn't kept. With the chords close together, it is: it stops the app from moving this chord.
  const usual = instrument === 'guitar' ? guitarVoicing(shown)?.lowest : inversions.close ? undefined : notes[0];
  const choose = (note: string, shape?: GuitarShape) => keep(!shape && (note === usual || (instrument === 'guitar' && !guitar)) ? null : { lowest: aboveRoot(shown, note), ...(shape ? { frets: shape.frets } : {}) });
  const differs = choice && (choice.frets !== undefined || usual === undefined || choice.lowest !== aboveRoot(shown, usual));
  /** The chosen note, where this key has no shape for it. */
  const lost = choice && missing.find((note) => aboveRoot(shown, note) === choice.lowest);

  return (
    <Sheet title={name} onClose={onClose}>
      <ChoiceRow
        label="Instrument in this panel"
        hideLabel
        value={instrument}
        onChange={(next) => onChange({ ...view, instrument: next })}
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
          {notes.length > 0 && lowest !== undefined && (
            <View style={styles.lowest}>
              <Text style={styles.label}>Lowest note</Text>
              {notes.map((note) => (
                <Chip key={note} label={formatNote(note, naming)} hint={`Lowest note ${formatNote(note, naming)}`} chosen={note === lowest} disabled={missing.includes(note)} onPress={() => choose(note)} />
              ))}
            </View>
          )}
          {missing.length > 0 && lowest !== undefined && (
            <Note>{`ChordFlow has no checked shape with ${missing.map((note) => formatNote(note, naming)).join(' or ')} at the bottom${lost ? ', so it shows the usual one in this key' : ''}.`}</Note>
          )}
          {piano && (
            <View style={styles.picture}>
              <PianoDiagram keys={piano} naming={naming} keyWidth={36} range={range} />
            </View>
          )}
          {instrument === 'guitar' && <GuitarShapes chord={chord} choice={choice} naming={naming} capo={capo} onChoose={choose} />}
          {/* Always there, so that nothing in the panel moves away from a finger. */}
          {(guitar || notes.length > 0) && <Button label={instrument === 'piano' && inversions.close ? 'Let ChordFlow choose' : 'Back to the usual shape'} disabled={!differs || lost !== undefined} onPress={() => keep(null)} />}
          {instrument === 'piano' && capo > 0 && <Note>{`This is how the chord sounds with the guitar's capo on fret ${capo}.`}</Note>}
          <InversionSwitches view={view} onChange={onChange} />
        </>
      ) : (
        <Note>{`ChordFlow isn't sure which notes ${name} has, so it can't show it.`}</Note>
      )}
    </Sheet>
  );
}

type ShapesProps = { chord: ShownChord; choice: Inversion | undefined; naming: ChordNaming; capo: number; onChoose: (lowest: string, shape?: GuitarShape) => void };

function GuitarShapes({ chord: { shown, voicing }, choice, naming, capo, onChoose }: ShapesProps) {
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const { guitar } = voicing();
  const withoutBass = 'text' in shown ? shown : { root: shown.root, suffix: shown.suffix };
  const found = guitar ?? guitarVoicing(withoutBass, choice && { ...choice, lowest: 0 });
  const shape = found?.shapes[found.index];
  const name = formatChord(shown, naming);

  if (!found || !shape) return <Note>{`ChordFlow has no checked shape for ${name}.`}</Note>;
  const { shapes, index, lowest } = found;
  const step = (by: number) => onChoose(lowest, index + by === 0 ? undefined : shapes[index + by]);
  return (
    <>
      {!guitar && 'bass' in shown && shown.bass && (
        <Note kind="warning">
          {`ChordFlow has no checked shape for ${name}. This is ${formatChord(withoutBass, naming)}, without the ${formatNote(shown.bass, naming)} as lowest note.`}
        </Note>
      )}
      <View style={styles.picture}>
        <GuitarDiagram shape={shape} width={height < 500 ? 140 : 230} />
      </View>
      <View style={styles.pager}>
        <Button label="‹" hint="Previous shape" disabled={index === 0} onPress={() => step(-1)} />
        <Text style={styles.count}>{`Shape ${index + 1} of ${shapes.length}`}</Text>
        <Button label="›" hint="Next shape" disabled={index === shapes.length - 1} onPress={() => step(1)} />
      </View>
      {capo > 0 && <Note>{`Frets are counted from the capo on fret ${capo}.`}</Note>}
    </>
  );
}

const useStyles = themed((c) => ({
  lowest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  label: { color: c.text, fontSize: 16, fontWeight: '600', marginRight: 6 },
  picture: { alignItems: 'center', paddingVertical: 12 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  count: { color: c.text, fontSize: 16, minWidth: 110, textAlign: 'center' },
}));
