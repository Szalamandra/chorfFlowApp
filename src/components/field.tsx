import { Text, TextInput, View, type TextInputProps } from 'react-native';

import { themed, useColors } from '@/theme';

type Props = TextInputProps & {
  label: string;
  help?: string;
  /** What is wrong with the value. Replaces the help text. */
  problem?: string;
};

export function Field({ label, help, problem, style, ...input }: Props) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, input.multiline && styles.tall, problem !== undefined && styles.wrong, style]}
        {...input}
      />
      {(problem ?? help) && <Text style={[styles.help, problem !== undefined && styles.problem]}>{problem ?? help}</Text>}
    </View>
  );
}

const useStyles = themed((c) => ({
  group: { gap: 6 },
  label: { color: c.text, fontSize: 16, fontWeight: '600' },
  input: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, color: c.text, fontSize: 17 },
  tall: { minHeight: 104, textAlignVertical: 'top' },
  wrong: { borderColor: c.error },
  help: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
  problem: { color: c.error },
}));
