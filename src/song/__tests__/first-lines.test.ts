import { countLines, firstLines, lineNumber } from '@/song/first-lines';
import { lineFromMarkup } from '@/song/samples';

const line = (id: string) => lineFromMarkup(id, id);
const sections = [
  { id: 's1', label: 'Verse', blocks: [line('a'), line('b'), line('c')] },
  { id: 's2', label: 'Empty', blocks: [] },
  { id: 's3', label: '', blocks: [line('d'), line('e')] },
];
const ids = (count: number) => firstLines(sections, 'blocks', count).map(({ id, blocks }) => [id, ...blocks.map((block) => block.id)]);

test('a song is cut after a number of lines, and a section without lines counts as one', () => {
  expect(countLines({ sections })).toBe(6);
  expect(ids(0)).toEqual([]);
  expect(ids(2)).toEqual([['s1', 'a', 'b']]);
  expect(ids(3)).toEqual([['s1', 'a', 'b', 'c']]);
  expect(ids(4)).toEqual([['s1', 'a', 'b', 'c'], ['s2']]);
  expect(ids(5)).toEqual([['s1', 'a', 'b', 'c'], ['s2'], ['s3', 'd']]);
});

test('with enough lines nothing is left out', () => {
  for (const count of [6, 7, 1000]) expect(firstLines(sections, 'blocks', count)).toEqual(sections);
});

test('the number of a line is just enough to have it drawn', () => {
  for (const id of ['a', 'b', 'c', 'd', 'e', 's1', 's2', 's3']) {
    const number = lineNumber({ sections }, id);
    expect(ids(number).flat()).toContain(id);
    expect(ids(number - 1).flat()).not.toContain(id);
  }
  expect(lineNumber({ sections }, 'gone')).toBe(0);
});
