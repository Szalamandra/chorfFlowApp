// The colours of the "Stage Light" look. The only place with colour values: screens use the names.
// They come from design/design.md, which leaves a few light ones open.
export type Colors = {
  background: string;
  /** Cards and panels. */
  surface: string;
  /** Buttons, fields and other parts that stand on a card. */
  surfaceRaised: string;
  border: string;
  text: string;
  textSecondary: string;
  /** The gold for filled areas, such as the main button. Too bright for text on the light theme. */
  accent: string;
  accentPressed: string;
  /** The gold for text and thin lines: chords, keys, links and chosen options. */
  accentText: string;
  onAccent: string;
  success: string;
  error: string;
  /** The soft light around the main button. */
  glow: string;
  /** Lies behind the line at the reading guide. */
  lit: string;
  /** Darkens the page behind a panel. */
  shade: string;
};

export const dark: Colors = {
  background: '#111110',
  surface: '#1C1B18',
  surfaceRaised: '#26241F',
  border: '#3A372F',
  text: '#F2EBDD',
  textSecondary: '#A8A294',
  accent: '#E9A93A',
  accentPressed: '#C98A1F',
  accentText: '#E9A93A',
  onAccent: '#111110',
  success: '#7FB069',
  error: '#D9644A',
  glow: 'rgba(233, 169, 58, 0.28)',
  lit: 'rgba(233, 169, 58, 0.1)',
  shade: 'rgba(0, 0, 0, 0.65)',
};

export const light: Colors = {
  background: '#F6F1E7',
  surface: '#EFE8DA',
  surfaceRaised: '#FFFDF8',
  border: '#D9D0BE',
  text: '#1B1A17',
  textSecondary: '#6B655A',
  accent: '#E9A93A',
  accentPressed: '#C98A1F',
  accentText: '#8F5E12',
  onAccent: '#111110',
  success: '#4A6B34',
  error: '#A8391F',
  glow: 'rgba(143, 94, 18, 0.18)',
  lit: 'rgba(255, 253, 248, 0.8)',
  shade: 'rgba(27, 26, 23, 0.5)',
};

/** How strongly practice mode shows the lines that aren't at the reading guide. They stay readable, because a player reads ahead. */
export const dimmedOpacity = (colors: Colors) => (colors === dark ? 0.5 : 0.75);

/** For the PDF, on white paper. */
export const paper = {
  background: '#FFFFFF',
  text: '#1B1A17',
  textSecondary: '#6B655A',
  chord: '#8F5E12',
  border: '#D9D0BE',
} as const;

/** The instrument drawings on paper, without the dark wood that would waste ink. `ivory` is what stands out on a fretboard. */
export const paperGuitar = { fretboard: paper.background, ivory: paper.text, ebony: paper.text, gold: paper.chord, onGold: paper.background, ink: paper.text } as const;
/** The gold is lighter here, so that a marked key differs from the black ones on a printer without colours. */
export const paperPiano = { ...paperGuitar, ivory: paper.background, gold: '#E9A93A', onGold: paper.text } as const;

/** A guitar tab on paper. */
export const paperTab = { number: paper.text, string: paper.textSecondary, name: paper.textSecondary, mark: paper.chord } as const;

/** A chord chart on paper. */
export const paperChart = { chord: paper.chord, line: paper.textSecondary, mark: paper.textSecondary } as const;

/** Piano notes on paper. The hands also differ on a printer without colours. */
export const paperNotes = {
  right: '#E9A93A',
  onRight: paper.text,
  left: paper.chord,
  onLeft: paper.text,
  name: paper.textSecondary,
  line: paper.textSecondary,
  thin: paper.border,
  shade: '#F0EBDF',
} as const;

export const paperSheet = { ink: paper.text, line: paper.textSecondary, name: paper.chord } as const;

/** The instrument drawings look the same on both themes. */
export const instrumentColors = {
  fretboard: '#3B2A1E',
  ivory: '#F2EBDD',
  ebony: '#111110',
  gold: '#E9A93A',
  onGold: '#111110',
} as const;
