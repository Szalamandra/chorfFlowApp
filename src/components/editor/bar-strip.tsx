import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Sheet } from '@/components/sheet';
import { themed } from '@/theme';

export type BarAction = 'copy' | 'add' | 'clear' | 'delete';

/** About the width of a chip with its gap. */
const CHIP = 53;

type Props = {
  /** Whether each bar has any notes. */
  bars: readonly { id: string; empty: boolean }[];
  chosenId: string | null;
  onChoose: (barId: string) => void;
  onAdd: () => void;
  onAction: (action: BarAction, barId: string) => void;
};

/** One button for each bar, and what can be done with the chosen one. */
export function BarStrip({ bars, chosenId, onChoose, onAdd, onAction }: Props) {
  const styles = useStyles();
  const index = bars.findIndex(({ id }) => id === chosenId);
  const chosen = bars[index];
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (index >= 0) list.current?.scrollTo({ x: Math.max(0, (index - 1.5) * CHIP), animated: true });
  }, [index]);
  // Entering a note changes one bar, and a long part has many buttons that stay the same.
  const latest = useRef(onChoose);
  useEffect(() => {
    latest.current = onChoose;
  }, [onChoose]);
  const choose = useCallback((barId: string) => latest.current(barId), []);
  return (
    <View style={styles.strip}>
      <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.bars}>
        {bars.map(({ id }, i) => (
          <BarChip key={id} id={id} number={i + 1} chosen={id === chosenId} onChoose={choose} />
        ))}
        <Chip label="+" hint="Add a bar at the end" gold onPress={onAdd} />
      </ScrollView>
      <BarMenu number={chosen ? index + 1 : null} what="notes" empty={chosen?.empty ?? true} only={bars.length === 1} onAction={(action) => chosen && onAction(action, chosen.id)} />
    </View>
  );
}

type MenuProps = {
  /** The number of the chosen bar, or null when none is chosen. */
  number: number | null;
  /** What the bars hold. */
  what: 'notes' | 'chords';
  empty: boolean;
  /** The last bar that is left can't be deleted. */
  only: boolean;
  onAction: (action: BarAction) => void;
};

/** What can be done with the chosen bar. */
export function BarMenu({ number, what, empty, only, onAction }: MenuProps) {
  const [open, setOpen] = useState(false);
  const run = (action: BarAction) => () => {
    setOpen(false);
    onAction(action);
  };
  return (
    <>
      <Button small label={number === null ? 'Bar…' : `Bar ${number}…`} disabled={number === null} onPress={() => setOpen(true)} />
      {open && number !== null && (
        <Sheet title={`Bar ${number}`} onClose={() => setOpen(false)}>
          <Button label="Copy it after itself" onPress={run('copy')} />
          <Button label="Add an empty bar after it" onPress={run('add')} />
          <Button label={`Clear its ${what}`} disabled={empty} onPress={run('clear')} />
          <Button label="Delete it" kind="danger" disabled={only} onPress={run('delete')} />
        </Sheet>
      )}
    </>
  );
}

type ChipProps = { id: string; number: number; chosen: boolean; onChoose: (barId: string) => void };

const BarChip = memo(function BarChip({ id, number, chosen, onChoose }: ChipProps) {
  return <Chip label={String(number)} hint={`Bar ${number}`} chosen={chosen} onPress={() => onChoose(id)} />;
});

const useStyles = themed(() => ({
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scroll: { flex: 1 },
  bars: { gap: 5 },
}));
