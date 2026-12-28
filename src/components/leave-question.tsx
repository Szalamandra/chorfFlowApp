import { usePreventRemove } from 'expo-router';
import { useState } from 'react';

import { Button } from './button';
import { Sheet } from './sheet';

type Props = {
  /** Asks before leaving while this is true. */
  unsaved: boolean;
  /** What would be lost. */
  message: string;
  stay: string;
  leave: string;
};

/** Asks before a page is left with something that isn't saved. */
export function LeaveQuestion({ unsaved, message, stay, leave }: Props) {
  /** What goes on with leaving, while the question is open. */
  const [leaving, setLeaving] = useState<{ goOn: () => void } | null>(null);
  const [given, setGiven] = useState(false);
  usePreventRemove(unsaved && !given, ({ repeat }) => setLeaving({ goOn: repeat }));
  if (!leaving) return null;
  return (
    <Sheet title="Leave without saving?" message={message} onClose={() => setLeaving(null)}>
      <Button label={stay} onPress={() => setLeaving(null)} />
      <Button
        label={leave}
        kind="danger"
        onPress={() => {
          setLeaving(null);
          setGiven(true);
          leaving.goOn();
        }}
      />
    </Sheet>
  );
}
