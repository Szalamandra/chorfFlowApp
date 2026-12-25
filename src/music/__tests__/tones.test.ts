import { formatTones } from '../transpose';

test.each([
  [0, 'Original key'],
  [1, '+½ tone'],
  [-1, '−½ tone'],
  [2, '+1 tone'],
  [-2, '−1 tone'],
  [-3, '−1½ tones'],
  [4, '+2 tones'],
  [11, '+5½ tones'],
])('%i semitones is shown as %s', (semitones, text) => {
  expect(formatTones(semitones)).toBe(text);
});
