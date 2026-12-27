import { useState } from 'react';

import { formatLength, parseLength } from '@/practice/length';

import { Button } from '../button';
import { Field } from '../field';
import { Note } from '../note';
import { Sheet } from '../sheet';

type Props = {
  length: number;
  estimated: boolean;
  /** Null goes back to the estimate. */
  onSave: (seconds: number | null) => void;
  onClose: () => void;
};

/** Types how long the song takes, which sets how fast it scrolls. */
export function LengthSheet({ length, estimated, onSave, onClose }: Props) {
  const [typed, setTyped] = useState(estimated ? '' : formatLength(length));
  const [tried, setTried] = useState(false);
  const seconds = parseLength(typed);
  const save = () => (seconds === null ? setTried(true) : onSave(seconds));
  return (
    <Sheet title="Song length" onClose={onClose}>
      <Note>{estimated ? `ChordFlow guessed about ${formatLength(length)} from the number of lines.` : 'The text scrolls evenly, from the first line to the last, in this time.'}</Note>
      <Field
        label="Minutes and seconds"
        value={typed}
        onChangeText={setTyped}
        placeholder={formatLength(length)}
        help="Such as 3:45 or 3.45"
        problem={tried && seconds === null ? 'Type a time from 0:10 to 60:00, such as 3:45 or 3.45.' : undefined}
        keyboardType="numeric"
        maxLength={5}
        autoFocus
        onSubmitEditing={save}
      />
      <Button label="Save" kind="main" onPress={save} />
      {!estimated && <Button label="Use the guess again" onPress={() => onSave(null)} />}
    </Sheet>
  );
}
