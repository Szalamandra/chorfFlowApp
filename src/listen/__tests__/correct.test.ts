import { nearest, removeTime, setLine } from '@/listen/correct';
import type { Sung } from '@/listen/lines';

const time = (line: string, from: number, unsure = false): Sung => ({ line, from, to: from + 2, letters: [{ at: 0, time: from }, { at: 3, time: from + 2 }], unsure });
const song = [time('a', 10), time('b', 15, true), time('chorus', 20), time('a', 40), time('chorus', 50)];
const list = (sung: readonly Sung[]) => sung.map(({ line, from }) => `${line} ${from}`);

test('the nearest time of a line', () => {
  expect(nearest(song, 'a', 24)).toBe(0);
  expect(nearest(song, 'a', 26)).toBe(3);
  expect(nearest(song, 'c', 26)).toBe(-1);
});

test('a small step moves the syllables along, and takes the mark away', () => {
  expect(setLine(song, 'b', 15.5)[1]).toEqual({ line: 'b', from: 15.5, to: 17.5, letters: [{ at: 0, time: 15.5 }, { at: 3, time: 17.5 }], unsure: false });
});

test('a larger step forgets the times of the syllables', () => {
  expect(setLine(song, 'b', 17)[1]).toEqual({ line: 'b', from: 17, to: 17, letters: [], unsure: false });
});

test('a line that was sure stays, and is sung once more, when others are sung in between', () => {
  expect(list(setLine(song, 'a', 24))).toEqual(['a 10', 'b 15', 'chorus 20', 'a 24', 'a 40', 'chorus 50']);
});

test('a marked line moves past others', () => {
  expect(list(setLine(song, 'b', 30))).toEqual(['a 10', 'chorus 20', 'b 30', 'a 40', 'chorus 50']);
});

test('a line without any time gets one', () => {
  expect(list(setLine(song, 'new', 5))).toEqual(['new 5', ...list(song)]);
  expect(list(setLine([], 'new', 5))).toEqual(['new 5']);
});

test('a time that is wrong goes away', () => {
  expect(list(removeTime(song, 3))).toEqual(['a 10', 'b 15', 'chorus 20', 'chorus 50']);
});
