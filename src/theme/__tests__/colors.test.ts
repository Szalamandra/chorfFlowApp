import { dark, light, type Colors } from '../colors';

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
const PAIRS: [text: keyof Colors, behind: keyof Colors][] = (['text', 'muted', 'accent', 'warning', 'danger'] as const).flatMap(
  (text) => (['background', 'header', 'surface'] as const).map((behind): [keyof Colors, keyof Colors] => [text, behind]),
);

describe.each([['dark', dark], ['light', light]] as const)('%s theme', (_, colors) => {
  test.each([...PAIRS, ['onAccent', 'accent'] as [keyof Colors, keyof Colors]])('%s is readable on %s', (text, behind) => {
    expect(contrast(colors[text], colors[behind])).toBeGreaterThanOrEqual(4.5);
  });
});
