import { dark, dimmedOpacity, instrumentColors, light, paper, paperGuitar, paperPiano, type Colors } from '../colors';

function brightness(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

// WCAG AA asks for at least 4.5 for normal text.
type Pair = [text: keyof Colors, behind: keyof Colors];
const PAIRS: Pair[] = [
  ...(['text', 'textSecondary', 'accentText', 'success'] as const).flatMap((text) =>
    (['background', 'surface', 'surfaceRaised'] as const).map((behind): Pair => [text, behind]),
  ),
  // The dark red from design.md is a little too weak on raised parts, so it isn't used there.
  ['error', 'background'],
  ['error', 'surface'],
  ['onAccent', 'accent'],
  ['onAccent', 'accentPressed'],
];

describe.each([['dark', dark], ['light', light]] as const)('%s theme', (_, colors) => {
  test.each(PAIRS)('%s is readable on %s', (text, behind) => {
    expect(contrast(colors[text], colors[behind])).toBeGreaterThanOrEqual(4.5);
  });
});

// Practice text is large, and WCAG AA asks for at least 3 for that.
test.each([['dark', dark], ['light', light]] as const)('dimmed practice lines are readable in the %s theme', (_, colors) => {
  const part = dimmedOpacity(colors);
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const behind = channels(colors.background);
  for (const name of ['text', 'accentText'] as const) {
    const mixed = channels(colors[name]).map((value, i) => Math.round(value * part + (behind[i] ?? 0) * (1 - part)));
    expect(contrast(`#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`, colors.background)).toBeGreaterThanOrEqual(3);
  }
});

test('everything on paper is readable', () => {
  for (const text of [paper.text, paper.textSecondary, paper.chord]) expect(contrast(text, paper.background)).toBeGreaterThanOrEqual(4.5);
  for (const colors of [paperGuitar, paperPiano]) expect(contrast(colors.onGold, colors.gold)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(paperGuitar.gold, paperGuitar.fretboard)).toBeGreaterThanOrEqual(4.5);
  // A marked key also has to differ from both kinds of keys on a printer without colours.
  expect(contrast(paperPiano.gold, paperPiano.ivory)).toBeGreaterThanOrEqual(1.8);
  expect(contrast(paperPiano.gold, paperPiano.ebony)).toBeGreaterThanOrEqual(4.5);
});

test('the instrument drawings are readable', () => {
  const { fretboard, ivory, ebony, gold, onGold } = instrumentColors;
  expect(contrast(ivory, fretboard)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(gold, fretboard)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(onGold, gold)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(ebony, ivory)).toBeGreaterThanOrEqual(4.5);
});
