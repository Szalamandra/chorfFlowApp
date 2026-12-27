import { parseKey } from '@/music/chord';

import { applyDetails, createSong, detailsForm, duplicateSong, EMPTY_FORM, readDetails } from '../details';
import { moveRoles } from '../import-text';
import { instrumentalSample, lyricsSample } from '../samples';
import { songSchema } from '../schema';
import { searchSongs } from '../search';

const ID = '33333333-3333-4333-8333-333333333333';

describe('keys', () => {
  test.each([['Am', 'Am'], ['bb', 'Bb'], [' f#m ', 'F#m'], ['C♯ minor', 'C#m'], ['E moll', 'Em'], ['D dúr', 'D'], ['G major', 'G']])(
    '%s is read as %s', (typed, key) => expect(parseKey(typed)).toBe(key));
  test.each([['Hm', 'Bm'], ['B', 'Bb'], ['Bb', 'Bb'], ['h moll', 'Bm']])('%s is read as %s in Hungarian naming', (typed, key) =>
    expect(parseKey(typed, 'hungarian')).toBe(key));
  test.each(['', 'H', 'Am7', 'M', 'C/G', 'hello'])('"%s" is not an English key', (typed) => expect(parseKey(typed)).toBeNull());
});

describe('the details form', () => {
  test('only needs a title', () => {
    expect(readDetails({ ...EMPTY_FORM, title: ' New ' }, 'english')).toEqual({
      details: { kind: 'lyrics', title: 'New', timeSignature: { beats: 4, unit: 4 }, capo: 0, links: [], notes: '' },
    });
    expect(readDetails(EMPTY_FORM, 'english')).toEqual({ problems: { title: expect.any(String) } });
  });

  test.each(['92.5', '92,5', ' 92,5 '])('accepts %s as BPM', (bpm) =>
    expect(readDetails({ ...EMPTY_FORM, title: 'x', bpm }, 'english')).toMatchObject({ details: { bpm: 92.5 } }));

  test('names every wrong field', () => {
    for (const bpm of ['19', '401', 'fast', '1e2', '-90'])
      expect(readDetails({ ...EMPTY_FORM, title: 'x', bpm }, 'english')).toEqual({ problems: { bpm: expect.any(String) } });
    for (const timeSignature of ['', '4', '4/5', '0/4', '33/4'])
      expect(readDetails({ ...EMPTY_FORM, title: 'x', timeSignature }, 'english')).toEqual({ problems: { timeSignature: expect.any(String) } });
    expect(Object.keys((readDetails({ ...EMPTY_FORM, key: 'zz', bpm: 'x' }, 'english') as { problems: object }).problems).sort()).toEqual(['bpm', 'key', 'title']);
  });

  test('splits links into lines', () =>
    expect(readDetails({ ...EMPTY_FORM, title: 'x', links: 'https://a.example\r\n\n b ' }, 'english')).toMatchObject({
      details: { links: ['https://a.example', 'b'] },
    }));

  test.each(['english', 'hungarian'] as const)('opening and saving changes nothing in %s naming', (naming) => {
    for (const sample of [lyricsSample, instrumentalSample, { ...lyricsSample, meta: { ...lyricsSample.meta, key: 'Bbm', bpm: 90.5, links: ['a', 'b'], capo: 3 } }]) {
      const read = readDetails(detailsForm(sample.meta, naming), naming);
      expect('details' in read && applyDetails(sample, read.details)).toEqual(sample);
    }
  });
});

test('new songs and duplicates are valid', () => {
  const read = readDetails({ ...EMPTY_FORM, title: 'New' }, 'english');
  if ('problems' in read) throw new Error('unexpected');
  expect(songSchema.safeParse(createSong(ID, read.details, [])).success).toBe(true);
  const copy = duplicateSong(lyricsSample, ID);
  expect(songSchema.safeParse(copy).success).toBe(true);
  expect(copy).toEqual({ ...lyricsSample, id: ID, meta: { ...lyricsSample.meta, title: 'Őszi fény (copy)' } });
});

test('search ignores accents, capitals and word order', () => {
  const songs = [{ title: 'Őszi fény', artist: 'Kovács' }, { title: 'Quiet steps', artist: null }];
  const found = (query: string) => searchSongs(songs, query).map((s) => s.title);
  expect(found('oszi')).toEqual(['Őszi fény']);
  expect(found('KOVACS  fény')).toEqual(['Őszi fény']);
  expect(found('steps')).toEqual(['Quiet steps']);
  expect(found(' ')).toHaveLength(2);
  expect(found('oszi steps')).toEqual([]);
});

test('lines switched by hand keep their switch when other lines change', () => {
  const roles = new Map([[0, 'words'], [2, 'chords']] as const);
  expect(moveRoles('A\nb\nc\nd', 'A\nb\nnew\nc\nd', roles)).toEqual(new Map([[0, 'words'], [3, 'chords']]));
  expect(moveRoles('A\nb\nc\nd', 'A\nb\nchanged\nd', roles)).toEqual(new Map([[0, 'words']]));
  expect(moveRoles('A\nb\nc\nd', '', roles)).toEqual(new Map());
});
