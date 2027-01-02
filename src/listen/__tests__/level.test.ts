import { judge, LEVELS, levelShare } from '@/listen/level';

const many = (level: number, count = LEVELS) => Array<number>(count).fill(level);

test('silence is only told after four seconds', () => {
  expect(judge(many(0.001, LEVELS - 1))).toBe('fine');
  expect(judge(many(0.001))).toBe('quiet');
  expect(judge([...many(0.001), 0.1])).toBe('fine');
  expect(judge([0.1, ...many(0.001)])).toBe('quiet');
});

test('one clap is not too loud, but a loud part is', () => {
  expect(judge([...many(0.3), 1])).toBe('fine');
  expect(judge([...many(0.3), 1, 1, 1, 1])).toBe('loud');
  expect(judge([1, 1, 1, 1, ...many(0.3)])).toBe('fine');
});

test('the display goes from nothing to full', () => {
  expect(levelShare(0)).toBe(0);
  expect(levelShare(1)).toBe(1);
  expect(levelShare(0.1)).toBeCloseTo(0.6);
});
