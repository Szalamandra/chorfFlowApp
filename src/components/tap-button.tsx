import { useEffect, useRef, useState } from 'react';
import { Pressable } from 'react-native';

import { formatLength } from '@/practice/length';
import { themed } from '@/theme';

import { FixedText } from './fixed-text';

type Props = {
  label: string;
  /** Not the main button of its page. */
  quiet?: boolean;
  hint?: string | undefined;
  /** Gives the seconds to show while the clock runs. */
  clock?: () => number;
  /** Gets the time when the finger touched the button. */
  onTap: (touched: number) => void;
};

/** A large button that counts from the moment it is touched, and not when the finger leaves it. */
export function TapButton({ label, quiet = false, hint, clock, onTap }: Props) {
  const styles = useStyles();
  const touched = useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${hint}, ${label}` : label}
      onPressIn={({ nativeEvent: { timestamp } }) => {
        touched.current = true;
        const now = performance.now();
        // The touch knows its own time, by the same clock. A busy phone can notice it a little later.
        onTap(timestamp <= now && now - timestamp < 1000 ? timestamp : now);
      }}
      // A screen reader presses the button without touching it.
      onPress={() => {
        if (!touched.current) onTap(performance.now());
        touched.current = false;
      }}
      style={({ pressed }) => [styles.tap, quiet ? styles.quiet : styles.main, pressed && (quiet ? styles.quietPressed : styles.mainPressed)]}>
      <FixedText style={[styles.tapLabel, quiet && styles.quietLabel]}>{label}</FixedText>
      {clock && <Seconds clock={clock} />}
    </Pressable>
  );
}

function Seconds({ clock }: { clock: () => number }) {
  const styles = useStyles();
  const latest = useRef(clock);
  useEffect(() => {
    latest.current = clock;
  });
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(latest.current())), 200);
    return () => clearInterval(timer);
  }, []);
  return <FixedText style={styles.tapTime}>{formatLength(now)}</FixedText>;
}

const useStyles = themed((c) => ({
  tap: { minHeight: 104, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  main: { borderColor: c.accent, backgroundColor: c.accent, boxShadow: `0 0 20px ${c.glow}` },
  mainPressed: { backgroundColor: c.accentPressed },
  quiet: { borderColor: c.accentText, backgroundColor: c.surfaceRaised },
  quietPressed: { backgroundColor: c.border },
  tapLabel: { color: c.onAccent, fontSize: 24, fontWeight: '700' },
  quietLabel: { color: c.accentText },
  tapTime: { color: c.onAccent, fontSize: 16, fontVariant: ['tabular-nums'] },
}));
