import { useState } from 'react';

import { formatLength, parseLength } from '@/practice/length';
import type { SongClock } from '@/practice/song-clock';

import { Button } from '../button';
import { Field } from '../field';
import { Note } from '../note';
import { Sheet } from '../sheet';

type Props = {
  clock: SongClock;
  /** The song has tapped times, used or not. */
  hasTaps: boolean;
  /** Null goes back to the estimate, or to the length as it was tapped. */
  onSave: (seconds: number | null) => void;
  /** Uses the tapped times, or scrolls evenly and keeps them. */
  onFollow: (follow: boolean) => void;
  onTapAlong: () => void;
  onClose: () => void;
};

const EXPLANATIONS = {
  height: 'The text scrolls evenly, from the first line to the last, in this time.',
  bars: 'Every bar gets its part of this time.',
  taps: 'The text follows your taps. Another length makes the whole song faster or slower.',
};

/** Types how long the song takes, which sets how fast it goes, and chooses what the text follows. */
export function LengthSheet({ clock: { clock, length, estimated, tapped }, hasTaps, onSave, onFollow, onTapAlong, onClose }: Props) {
  const [typed, setTyped] = useState(estimated ? '' : formatLength(length));
  const [tried, setTried] = useState(false);
  const seconds = parseLength(typed);
  const save = () => (seconds === null ? setTried(true) : onSave(seconds));
  const changed = tapped !== null && Math.abs(tapped - length) > 0.5;
  return (
    <Sheet title="Song length" onClose={onClose}>
      <Note>{estimated ? `ChordFlow guessed about ${formatLength(length)} from the number of lines${clock === 'bars' ? ' and bars' : ''}.` : EXPLANATIONS[clock]}</Note>
      <Field
        label="Minutes and seconds"
        value={typed}
        onChangeText={setTyped}
        placeholder={formatLength(length)}
        help="Such as 3:45 or 3.45"
        problem={tried && seconds === null ? 'Type a time from 0:10 to 60:00, such as 3:45 or 3.45.' : undefined}
        keyboardType="numeric"
        maxLength={5}
        autoFocus={!hasTaps}
        onSubmitEditing={save}
      />
      <Button label="Save" kind="main" onPress={save} />
      {changed && <Button label={`As tapped, ${formatLength(tapped)}`} onPress={() => onSave(null)} />}
      {!estimated && tapped === null && <Button label="Use the guess again" onPress={() => onSave(null)} />}
      {hasTaps && <Button label={tapped === null ? 'Follow my taps again' : 'Scroll evenly again'} onPress={() => onFollow(tapped === null)} />}
      <Button label={hasTaps ? 'Tap along again' : 'Tap along'} onPress={onTapAlong} />
    </Sheet>
  );
}
