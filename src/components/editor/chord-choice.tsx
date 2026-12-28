import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { formatChord, formatNote, parseChord } from '@/music/chord';
import { transposeChord } from '@/music/transpose';
import type { Chord } from '@/song/schema';
import { themed } from '@/theme';

import type { ChordStyle } from './editor-line';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const TYPES = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', 'aug', '6', 'm6', '9', 'add9', 'm7b5'];

/** The name of a stored chord as the page shows it. */
export const chordName = (chord: Chord, { shift, accidentals, naming }: ChordStyle) => formatChord(transposeChord(chord, shift, accidentals), naming);

type Props = ChordStyle & {
  /** The stored chord that is being changed. */
  current: Chord | undefined;
  /** The chords of the song as stored, the most used first. */
  used: readonly Chord[];
  /** Gets a stored chord from the song, or one as entered, in the key on the screen. */
  onChoose: (chord: Chord, from: 'song' | 'screen') => void;
};

/** Chooses a chord: one of the song, or any other by its parts or its name. */
export function ChordChoice({ current, used, onChoose, ...style }: Props) {
  const styles = useStyles();
  const { naming } = style;
  const show = (chord: Chord) => chordName(chord, style);
  const [typed, setTyped] = useState(current ? show(current) : '');
  const [bassOpen, setBassOpen] = useState(false);
  const entered = parseChord(typed, naming);
  const parts = entered && 'root' in entered ? entered : null;
  const build = (changes: Partial<NonNullable<typeof parts>>) => setTyped(formatChord({ root: 'C', suffix: '', ...parts, ...changes }, naming));

  return (
    <>
      {used.length > 0 && (
        <>
          <Text style={styles.heading}>Used in this song</Text>
          <View style={styles.row}>
            {used.map((chord) => (
              <Chip key={show(chord)} label={show(chord)} hint={`Use ${show(chord)}`} gold onPress={() => onChoose(chord, 'song')} />
            ))}
          </View>
        </>
      )}
      <Text style={styles.heading}>{used.length > 0 ? 'Another chord' : 'Choose a chord'}</Text>
      <View style={styles.row}>
        {ROOTS.map((root) => (
          <Chip key={root} label={formatNote(root, naming)} hint={`Root ${formatNote(root, naming)}`} chosen={parts?.root === root} onPress={() => build({ root })} />
        ))}
      </View>
      {parts && (
        <View style={styles.row}>
          {TYPES.map((suffix) => (
            <Chip key={suffix} label={suffix || 'major'} hint={`Type ${suffix || 'major'}`} chosen={parts.suffix === suffix} onPress={() => build({ suffix })} />
          ))}
        </View>
      )}
      {parts && bassOpen && (
        <View style={styles.row}>
          <Chip label="No bass note" chosen={!parts.bass} onPress={() => setTyped(formatChord({ root: parts.root, suffix: parts.suffix }, naming))} />
          {ROOTS.map((bass) => (
            <Chip key={bass} label={`/${formatNote(bass, naming)}`} hint={`Bass ${formatNote(bass, naming)}`} chosen={parts.bass === bass} onPress={() => build({ bass })} />
          ))}
        </View>
      )}
      {parts && !bassOpen && (
        <View style={styles.row}>
          <Button small label={parts.bass ? 'Change the bass note' : 'Add a bass note'} onPress={() => setBassOpen(true)} />
        </View>
      )}
      <Field label="Or type it" value={typed} onChangeText={setTyped} maxLength={40} autoCorrect={false} autoCapitalize="none" />
      {entered && !parts && <Note>{`ChordFlow doesn't know “${typed.trim()}” as a chord. It is kept as text and stays the same in every key.`}</Note>}
      <Button
        kind="main"
        label={entered ? `${current ? 'Change to' : 'Add'} ${formatChord(entered, naming)}` : current ? 'Change chord' : 'Add chord'}
        disabled={!entered || (current !== undefined && typed.trim() === show(current))}
        onPress={() => entered && onChoose(entered, 'screen')}
      />
    </>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heading: { color: c.text, fontSize: 16, fontWeight: '600', marginTop: 6 },
}));
