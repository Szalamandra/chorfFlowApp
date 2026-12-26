import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import { formatChord, formatNote, parseChord } from '@/music/chord';
import { splitLetters } from '@/music/graphemes';
import { transposeChord } from '@/music/transpose';
import { chordPlaces, type Direction } from '@/song/edit';
import type { Chord, LyricLine } from '@/song/schema';
import { themed } from '@/theme';

import type { ChordStyle } from './editor-line';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const TYPES = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', 'aug', '6', 'm6', '9', 'add9', 'm7b5'];
// Longer than any real word: a guitar tab typed as text. A button for every dash would push the chords off the screen.
const LONGEST_WORD = 40;

type Props = ChordStyle & {
  line: LyricLine;
  /** The chord being changed, or null for a new one at `at`. */
  chordId: string | null;
  at: number;
  /** The chords of the song as stored, the most used first. */
  used: readonly Chord[];
  /** Gets a stored chord from the song, or one as entered, in the key on the screen. */
  onChoose: (chord: Chord, from: 'song' | 'screen') => void;
  onMove: (at: number) => void;
  onStep: (direction: Direction) => void;
  onAnother: () => void;
  onDelete: () => void;
  onClose: () => void;
};

/** Chooses a chord and its letter. Chord names are shown and typed as on the page. */
export function ChordPicker({ line, chordId, at, used, shift, accidentals, naming, onChoose, onMove, onStep, onAnother, onDelete, onClose }: Props) {
  const styles = useStyles();
  const show = (chord: Chord) => formatChord(transposeChord(chord, shift, accidentals), naming);
  const current = line.chords.find(({ id }) => id === chordId)?.chord;
  const [typed, setTyped] = useState(current ? show(current) : '');
  const [bassOpen, setBassOpen] = useState(false);
  const entered = parseChord(typed, naming);
  const parts = entered && 'root' in entered ? entered : null;

  const letters = splitLetters(line.text);
  const places = chordPlaces(line.text);
  const hasWords = line.text.trim() !== '';
  const start = at < letters.length ? (places.findLast((place) => place <= at) ?? 0) : letters.length;
  const length = letters.slice(start).findIndex((letter) => letter.trim() === '');
  const word = letters.slice(start, length < 0 ? undefined : start + length);
  const isWord = word.length > 0 && word.length <= LONGEST_WORD;
  const where = !hasWords ? '' : word.length > 0 ? ` on “${isWord ? word.join('') : `${word.slice(0, 12).join('')}…`}”` : ' after the last word';

  const build = (changes: Partial<NonNullable<typeof parts>>) => setTyped(formatChord({ root: 'C', suffix: '', ...parts, ...changes }, naming));

  return (
    <Sheet title={`${current ? show(current) : 'Chord'}${where}`} onClose={onClose}>
      {isWord && (
        <View style={styles.row}>
          {word.map((letter, i) => (
            <Chip key={i} label={letter} hint={`Letter ${i + 1}, ${letter}`} chosen={start + i === at} onPress={() => onMove(start + i)} />
          ))}
        </View>
      )}
      {(hasWords || (chordId !== null && line.chords.length > 1)) && (
        <View style={styles.row}>
          <Button small label={hasWords ? '‹ Previous word' : '‹ Earlier'} onPress={() => onStep(-1)} />
          <Button small label={hasWords ? 'Next word ›' : 'Later ›'} onPress={() => onStep(1)} />
        </View>
      )}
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
      {current && (
        <>
          <Button label="Add another chord here" onPress={onAnother} />
          <Button kind="danger" label="Delete chord" onPress={onDelete} />
        </>
      )}
    </Sheet>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heading: { color: c.text, fontSize: 16, fontWeight: '600', marginTop: 6 },
}));
