import { View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Sheet } from '@/components/sheet';
import { splitLetters } from '@/music/graphemes';
import { chordPlaces, type Direction } from '@/song/edit';
import type { Chord, LyricLine } from '@/song/schema';
import { themed } from '@/theme';

import { ChordChoice, chordName } from './chord-choice';
import type { ChordStyle } from './editor-line';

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
export function ChordPicker({ line, chordId, at, used, onChoose, onMove, onStep, onAnother, onDelete, onClose, ...style }: Props) {
  const styles = useStyles();
  const current = line.chords.find(({ id }) => id === chordId)?.chord;

  const letters = splitLetters(line.text);
  const places = chordPlaces(line.text);
  const hasWords = line.text.trim() !== '';
  const start = at < letters.length ? (places.findLast((place) => place <= at) ?? 0) : letters.length;
  const length = letters.slice(start).findIndex((letter) => letter.trim() === '');
  const word = letters.slice(start, length < 0 ? undefined : start + length);
  const isWord = word.length > 0 && word.length <= LONGEST_WORD;
  const where = !hasWords ? '' : word.length > 0 ? ` on “${isWord ? word.join('') : `${word.slice(0, 12).join('')}…`}”` : ' after the last word';

  return (
    <Sheet title={`${current ? chordName(current, style) : 'Chord'}${where}`} onClose={onClose}>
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
      <ChordChoice {...style} current={current} used={used} onChoose={onChoose} />
      {current && (
        <>
          <Button label="Add another chord here" onPress={onAnother} />
          <Button kind="danger" label="Delete chord" onPress={onDelete} />
        </>
      )}
    </Sheet>
  );
}

const useStyles = themed(() => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
}));
