import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Text, TextInput, View } from 'react-native';

import { themed } from '@/theme';

/** What is being typed in, and where the cursor starts, counted in UTF-16 units as the phone does. */
export type TypingTarget = { id: string; cursor: number };

type Props = {
  target: TypingTarget;
  label: string;
  value: string;
  /** Gets the whole text, which may hold line breaks, and the end of the selection before the change. */
  onText: (text: string, selectionEnd: number) => void;
  /** Backspace was pressed with the cursor at the very start. */
  onBackspaceAtStart: () => void;
  children?: ReactNode;
};

/**
 * The text field above the keyboard. It stays the same field while the target changes,
 * so the keyboard doesn't close and open again between lines.
 */
export function TypingBar({ target, label, value, onText, onBackspaceAtStart, children }: Props) {
  const styles = useStyles();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const selection = useRef({ start: target.cursor, end: target.cursor });
  // The phone may send the next letter before it knows that Enter moved on to a new line.
  // That text still starts with the old line and its line break, which are taken off again.
  const passed = useRef('');
  const [placed, setPlaced] = useState<TypingTarget | null>(null);

  useEffect(() => {
    selection.current = { start: target.cursor, end: target.cursor };
    input.current?.focus();
  }, [target]);

  return (
    <View style={styles.bar}>
      {children}
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        multiline
        style={styles.input}
        value={value}
        // Only until the cursor is where it should start. After that it belongs to the person typing.
        selection={placed === target ? undefined : { start: target.cursor, end: target.cursor }}
        onSelectionChange={({ nativeEvent }) => {
          selection.current = nativeEvent.selection;
          setPlaced(target);
        }}
        onChangeText={(raw) => {
          const late = passed.current !== '' && raw.startsWith(passed.current);
          const text = late ? raw.slice(passed.current.length) : raw;
          if (!late) passed.current = '';
          if (/[\r\n]/.test(text)) passed.current = raw.slice(0, Math.max(raw.lastIndexOf('\n'), raw.lastIndexOf('\r')) + 1);
          onText(text, selection.current.end);
        }}
        onKeyPress={(event) => {
          const { start, end } = selection.current;
          if (event.nativeEvent.key !== 'Backspace' || start !== 0 || end !== 0) return;
          event.preventDefault();
          onBackspaceAtStart();
        }}
      />
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: { gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  label: { color: c.textSecondary, fontSize: 13 },
  input: {
    minHeight: 48,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.accentText,
    backgroundColor: c.background,
    color: c.text,
    fontSize: 18,
  },
}));
