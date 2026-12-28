import { TextInput } from 'react-native';

import { themed, useColors } from '@/theme';

/** Searches the titles and artists of the library. */
export function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const styles = useStyles();
  const { textSecondary } = useColors();
  return (
    <TextInput
      accessibilityLabel="Search songs"
      placeholder="Search title or artist"
      placeholderTextColor={textSecondary}
      style={styles.search}
      value={value}
      onChangeText={onChange}
      autoCorrect={false}
      returnKeyType="search"
    />
  );
}

const useStyles = themed((c) => ({
  search: { minHeight: 52, marginHorizontal: 16, marginTop: 8, marginBottom: 4, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, color: c.text, fontSize: 17 },
}));
