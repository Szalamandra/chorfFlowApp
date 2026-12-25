import { StyleSheet, useColorScheme, type TextStyle } from 'react-native';

import { useSettings } from '@/settings/settings-context';

import { dark, light, type Colors } from './colors';

/** The typeface for song titles, page titles and lyrics on paper. Loaded in the root layout. */
export const TITLE_FONT = 'Literata_600SemiBold';

export function useColors(): Colors {
  const { theme } = useSettings().settings;
  const phone = useColorScheme();
  return (theme === 'system' ? phone : theme) === 'light' ? light : dark;
}

/** Makes a hook that gives a component its styles in the current colours. */
export function themed<Styles extends Record<string, TextStyle>>(create: (colors: Colors) => Styles): () => Styles {
  const made = new Map<Colors, Styles>();
  return function useStyles() {
    const colors = useColors();
    let styles = made.get(colors);
    if (!styles) {
      styles = StyleSheet.create(create(colors)) as Styles;
      made.set(colors, styles);
    }
    return styles;
  };
}
