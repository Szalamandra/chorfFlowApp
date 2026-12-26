import { Button } from '@/components/button';
import { Note } from '@/components/note';
import { PastedText, readPasted, type Pasted } from '@/components/pasted-text';
import { Sheet } from '@/components/sheet';

type Props = {
  pasted: Pasted;
  /** The key the chords are read in, if it isn't the song's own. */
  screenKey: string | null;
  onChange: (pasted: Pasted) => void;
  onAdd: () => void;
  onClose: () => void;
};

/** Adds pasted text with chords to the end of a song. */
export function PasteSheet({ pasted, screenKey, onChange, onAdd, onClose }: Props) {
  const { sections } = readPasted(pasted);
  return (
    <Sheet title="Paste lyrics and chords" onClose={onClose}>
      {screenKey && <Note>{`The chords are read in the key on the screen, ${screenKey}.`}</Note>}
      <PastedText pasted={pasted} onChange={onChange} />
      <Button kind="main" label="Add to the end of the song" disabled={sections.length === 0} onPress={onAdd} />
    </Sheet>
  );
}
