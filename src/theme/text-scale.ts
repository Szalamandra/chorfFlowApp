// The phone's font size setting. See "Large fonts" in PLAN.md.
import { useWindowDimensions } from 'react-native';

/** How much larger the phone wants text to be. Android goes up to 2. */
const LARGEST = 2;

/**
 * For song text: words, chords, tabs and piano notes. Multiply their size by this, and turn off React Native's
 * own scaling with `allowFontScaling={false}`. Their places are calculated, so everything has to grow together.
 */
export function useTextScale(): number {
  return Math.min(LARGEST, useWindowDimensions().fontScale || 1);
}
