// Written from "Large fonts" in PLAN.md.
import { useTextScale } from '@/theme/text-scale';

let mockFontScale: number | undefined;
jest.mock('react-native', () => ({ useWindowDimensions: () => ({ fontScale: mockFontScale }) }));

test.each([
  [1, 1],
  [0.85, 0.85],
  [1.3, 1.3],
  [2, 2],
  [3, 2],
  [undefined, 1], // the browser doesn't have this setting
  [0, 1],
])('a phone set to %p enlarges songs %p times', (phone, expected) => {
  mockFontScale = phone;
  expect(useTextScale()).toBe(expected);
});
