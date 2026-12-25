// The only place with colour values. Screens use the names.
export type Colors = {
  background: string;
  header: string;
  /** Buttons, fields and other raised parts. */
  surface: string;
  line: string;
  text: string;
  muted: string;
  /** Musical information (chords and keys), and the one main action on a screen. */
  accent: string;
  onAccent: string;
  warning: string;
  danger: string;
  /** The hyphen line inside words that chords pull apart. */
  gap: string;
  /** Darkens the page behind a sheet. */
  shade: string;
};

export const dark: Colors = {
  background: '#141311',
  header: '#1B1A18',
  surface: '#24221F',
  line: '#38352F',
  text: '#F3EEE3',
  muted: '#B8B0A1',
  accent: '#7FB5AC',
  onAccent: '#141311',
  warning: '#D9B36C',
  danger: '#E8998B',
  gap: '#8D8678',
  shade: 'rgba(0, 0, 0, 0.6)',
};

export const light: Colors = {
  background: '#F4F6F4',
  header: '#EAEEEB',
  surface: '#E0E6E2',
  line: '#C6CFCA',
  text: '#1D2321',
  muted: '#505A56',
  accent: '#1C6158',
  onAccent: '#FFFFFF',
  warning: '#74500E',
  danger: '#9C2F22',
  gap: '#7A8580',
  shade: 'rgba(20, 28, 25, 0.45)',
};
