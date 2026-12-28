import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import * as edit from '@/song/edit';
import { findBars } from '@/song/edit-bars';
import type { SongDoc } from '@/song/schema';
import { describeSection } from '@/song/section-names';
import { themed } from '@/theme';

const KINDS = { tab: 'Guitar tab', piano: 'Piano notes', chart: 'Chord chart' };

type Props = {
  song: SongDoc;
  /** The chosen line or section. */
  id: string;
  onMove: (direction: edit.Direction) => void;
  onCopy: () => void;
  onDelete: () => void;
  onSplit: () => void;
  onJoin: () => void;
  onCopyChords: (fromId: string) => void;
};

/** What can be done with the chosen line or section. */
export function ArrangeBar({ song, id, onMove, onCopy, onDelete, onSplit, onJoin, onCopyChords }: Props) {
  const styles = useStyles();
  const [open, setOpen] = useState<'more' | 'chords' | null>(null);
  const section = song.sections.find((s) => s.id === id);
  const home = edit.findSection(song, id);
  const line = edit.findLine(song, id);
  const bars = findBars(song, id);
  const kind = bars ? KINDS[bars.type] : '';
  const name = section ? describeSection(section) : bars ? kind : line?.text.trim() || 'Line without words';
  const withChords = song.sections.filter(
    (s) => s.id !== id && s.blocks.some((block) => block.type === 'lyric' && block.text.trim() !== '' && block.chords.length > 0),
  );
  const close = (action: () => void) => () => {
    setOpen(null);
    action();
  };

  return (
    <View style={styles.bar}>
      <Text numberOfLines={1} style={styles.name}>{bars ? `${kind}: ${bars.measures.length} ${bars.measures.length === 1 ? 'bar' : 'bars'}` : `${section ? 'Section' : 'Line'}: ${name}`}</Text>
      <View style={styles.row}>
        <Button small label="Up" disabled={edit.move(song, id, -1) === song} onPress={() => onMove(-1)} />
        <Button small label="Down" disabled={edit.move(song, id, 1) === song} onPress={() => onMove(1)} />
        <Button small label="Copy" onPress={onCopy} />
        <Button small label="Delete" onPress={onDelete} />
        <Button small label="More" onPress={() => setOpen('more')} />
      </View>
      {open === 'more' && (
        <Sheet title={name} onClose={() => setOpen(null)}>
          {section ? (
            <>
              <Button label="Join with the section above" disabled={song.sections[0]?.id === id} onPress={close(onJoin)} />
              <Button label="Copy chords from…" disabled={withChords.length === 0} onPress={() => setOpen('chords')} />
              {withChords.length === 0 && <Note>No other section has chords to copy.</Note>}
            </>
          ) : (
            <Button label="Start a new section here" disabled={home?.blocks[0]?.id === id} onPress={close(onSplit)} />
          )}
        </Sheet>
      )}
      {open === 'chords' && (
        <Sheet title={`Copy chords to ${name}`} onClose={() => setOpen(null)}>
          <Note>Choose where the chords come from. They go line by line. Lines that already have chords stay as they are.</Note>
          {withChords.map((from) => (
            <Button key={from.id} label={describeSection(from)} hint={`Copy chords from ${describeSection(from)}`} onPress={close(() => onCopyChords(from.id))} />
          ))}
        </Sheet>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: { gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  name: { color: c.textSecondary, fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
}));
