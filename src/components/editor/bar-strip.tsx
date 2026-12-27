import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
  const [open, setOpen] = useState(false);
  const index = bars.findIndex(({ id }) => id === chosenId);
  const chosen = bars[index];
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (index >= 0) list.current?.scrollTo({ x: Math.max(0, (index - 1.5) * CHIP), animated: true });
  }, [index]);
  const run = (action: BarAction) => () => {
    setOpen(false);
    if (chosen) onAction(action, chosen.id);
  };
  return (
    <View style={styles.strip}>
      <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.bars}>
        {bars.map(({ id }, i) => (
          <Chip key={id} label={String(i + 1)} hint={`Bar ${i + 1}`} chosen={id === chosenId} onPress={() => onChoose(id)} />
        ))}
        <Chip label="+" hint="Add a bar at the end" gold onPress={onAdd} />
      </ScrollView>
      <Button small label={chosen ? `Bar ${index + 1}…` : 'Bar…'} disabled={!chosen} onPress={() => setOpen(true)} />
      {open && chosen && (
        <Sheet title={`Bar ${index + 1}`} onClose={() => setOpen(false)}>
          <Button label="Copy it after itself" onPress={run('copy')} />
          <Button label="Add an empty bar after it" onPress={run('add')} />
          <Button label="Clear its notes" disabled={chosen.empty} onPress={run('clear')} />
          <Button label="Delete it" kind="danger" disabled={bars.length === 1} onPress={run('delete')} />
        </Sheet>
      )}
    </View>
  );
}

const useStyles = themed(() => ({
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scroll: { flex: 1 },
  bars: { gap: 5 },
}));
