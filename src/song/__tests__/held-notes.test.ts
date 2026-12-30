// Written from "Piano notes: held notes" and song version 4 in PLAN.md, not from the code.
import { addBar, clearBar, copyBar, deleteBar } from '@/song/edit-bars';
import { deleteNotes, findPiano, holdNotes, holdsOf, stepNotes, tapKey } from '@/song/edit-piano';
import { dropLooseHolds, heldNotes, reachesEnd, startsWith } from '@/song/held-notes';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import { SCHEMA_VERSION, songSchema, type PianoBlock, type SongDoc } from '@/song/schema';
import { readSong } from '@/song/upgrade';

type Note = PianoBlock['measures'][number]['notes'][number];

const note = (id: string, tick: number, durationTicks: number, midi = 60, hand: 'L' | 'R' = 'R', held = false): Note => ({
  id,
  tick,
  durationTicks,
  midi,
  hand,
  ...(held && { held: true as const }),
});
/** Ends with a bar of 4/4. */
const end = (id: string, held = false, midi = 60, hand: 'L' | 'R' = 'R') => note(id, 1440, 480, midi, hand, held);
const block = (...bars: Note[][]): PianoBlock => ({
  type: 'piano',
  id: 'P',
  timeSignature: { beats: 4, unit: 4 },
  measures: bars.map((notes, i) => ({ id: `m${i + 1}`, notes })),
});
const song = (...bars: Note[][]): SongDoc => ({ ...lyricsSample, sections: [{ id: 's', label: '', blocks: [block(...bars)] }] });
const ids = () => {
  let count = 0;
  return () => `new${++count}`;
};
const written = (doc: SongDoc) => {
  expect(songSchema.safeParse(doc).success).toBe(true);
  return findPiano(doc, 'P')!.measures.map((m) =>
    [...m.notes]
      .sort((a, b) => a.tick - b.tick || a.midi - b.midi)
      .map((n) => `${n.tick}+${n.durationTicks}:${n.midi}${n.hand}${n.held ? '~' : ''}`)
      .join(' '),
  );
};

describe('when a mark counts', () => {
  const on = (piano: PianoBlock) => [...heldNotes(piano).on];

  test('marked, ends with its bar, same hand and key at the start of the next bar', () => {
    const found = heldNotes(block([end('a', true)], [note('b', 0, 480)]));
    expect([...found.on]).toEqual([['a', 'b']]);
    expect([...found.from]).toEqual(['b']);
  });

  test('it can go on over several bars', () => {
    const found = heldNotes(block([end('a', true)], [note('b', 0, 1920, 60, 'R', true)], [note('c', 0, 480)]));
    expect([...found.on]).toEqual([['a', 'b'], ['b', 'c']]);
    expect([...found.from]).toEqual(['b', 'c']);
  });

  test.each([
    ['not marked', block([end('a')], [note('b', 0, 480)])],
    ['not ending with its bar', block([note('a', 960, 480, 60, 'R', true)], [note('b', 0, 480)])],
    ['another key', block([end('a', true)], [note('b', 0, 480, 61)])],
    ['the other hand', block([end('a', true)], [note('b', 0, 480, 60, 'L')])],
    ['later in the next bar', block([end('a', true)], [note('b', 120, 480)])],
    ['two bars on', block([end('a', true)], [], [note('b', 0, 480)])],
    ['the last bar', block([end('a', true)])],
    ['no bars', block()],
  ])('not: %s', (_, piano) => {
    expect(on(piano)).toEqual([]);
    expect([...heldNotes(piano).from]).toEqual([]);
  });

  test('reachesEnd and startsWith', () => {
    const piano = block([], [note('b', 0, 480, 60, 'L')]);
    expect(reachesEnd(piano, { tick: 1440, durationTicks: 480 })).toBe(true);
    expect(reachesEnd(piano, { tick: 960, durationTicks: 480 })).toBe(false);
    expect(startsWith(piano.measures[1], 60)?.id).toBe('b');
    expect(startsWith(piano.measures[1], 61)).toBeUndefined();
    expect(startsWith(undefined, 60)).toBeUndefined();
  });

  test('dropLooseHolds removes only the marks that do not count', () => {
    const piano = block([end('a', true), end('x', true, 67)], [note('b', 0, 480)]);
    dropLooseHolds(piano);
    expect(piano.measures[0]!.notes).toEqual([end('a', true), end('x', false, 67)]);
    expect(piano.measures[0]!.notes[1]).not.toHaveProperty('held');
  });
});

describe('Hold in the editor', () => {
  const hold = (doc: SongDoc, noteIds: string[], on = true, length = 480) => holdNotes(doc, 'P', noteIds, on, length, ids());
  const of = (doc: SongDoc, ...noteIds: string[]) => holdsOf(findPiano(doc, 'P')!, noteIds);

  test('marks a note when the next bar already begins with its key', () => {
    const doc = song([end('a')], [note('b', 0, 960)]);
    expect(of(doc, 'a')).toEqual({ can: true, held: false });
    const next = hold(doc, ['a']);
    expect(written(next)).toEqual(['1440+480:60R~', '0+960:60R']);
    expect(of(next, 'a')).toEqual({ can: true, held: true });
  });

  test('else adds a note of the length chosen last', () => {
    expect(written(hold(song([end('a')], []), ['a'], true, 960))).toEqual(['1440+480:60R~', '0+960:60R']);
  });

  test('the added note is shortened where the next note on its key begins', () => {
    expect(written(hold(song([end('a')], [note('b', 240, 480)]), ['a'], true, 960))).toEqual(['1440+480:60R~', '0+240:60R 240+480:60R']);
  });

  test('at the end of the last bar, a new bar is added first', () => {
    expect(written(hold(song([end('a', false, 48, 'L')]), ['a']))).toEqual(['1440+480:48L~', '0+480:48L']);
  });

  test('marks all chosen notes that end with their bar, and no others', () => {
    const next = hold(song([note('x', 0, 480, 72), end('a'), end('c', false, 64)], []), ['x', 'a', 'c']);
    expect(written(next)).toEqual(['0+480:72R 1440+480:60R~ 1440+480:64R~', '0+480:60R 0+480:64R']);
  });

  test('a note that does not end its bar cannot be held', () => {
    const doc = song([note('a', 0, 480)], []);
    expect(of(doc, 'a').can).toBe(false);
    expect(written(hold(doc, ['a']))).toEqual(['0+480:60R', '']);
  });

  test('not when the other hand has that key there', () => {
    const doc = song([end('a')], [note('b', 0, 480, 60, 'L')]);
    expect(of(doc, 'a').can).toBe(false);
    expect(written(hold(doc, ['a']))).toEqual(['1440+480:60R', '0+480:60L']);
  });

  test('on a held note removes only the mark', () => {
    const next = hold(song([end('a', true)], [note('b', 0, 480)]), ['a'], false);
    expect(written(next)).toEqual(['1440+480:60R', '0+480:60R']);
  });
});

describe('a mark that does not count any more is removed', () => {
  const held = () => song([end('a', true)], [note('b', 0, 480)]);
  const tap = (tick: number, barId: string, hand: 'L' | 'R') => tapKey(held(), 'P', { barId, tick, hand }, 60, 480, ids());

  test.each<[string, () => SongDoc, string[]]>([
    ['the second note is deleted', () => deleteNotes(held(), 'P', ['b']), ['1440+480:60R', '']],
    ['the first note is deleted', () => deleteNotes(held(), 'P', ['a']), ['', '0+480:60R']],
    ['the second note changes hands', () => tap(0, 'm2', 'L'), ['1440+480:60R', '0+480:60L']],
    ['the first note changes hands', () => tap(1440, 'm1', 'L'), ['1440+480:60L', '0+480:60R']],
    ['the key removes the second note', () => tap(0, 'm2', 'R'), ['1440+480:60R', '']],
    ['the first note gets shorter', () => stepNotes(held(), 'P', ['a'], 8, -1), ['1440+240:60R', '0+480:60R']],
    ['a bar is added between them', () => addBar(held(), 'P', 'm1', ids()), ['1440+480:60R', '', '0+480:60R']],
    ['the first bar is copied, but the copy keeps its mark before that note', () => copyBar(held(), 'P', 'm1', ids()), ['1440+480:60R', '1440+480:60R~', '0+480:60R']],
    ['the second bar is cleared', () => clearBar(held(), 'P', 'm2'), ['1440+480:60R', '']],
    ['the second bar is deleted', () => deleteBar(held(), 'P', 'm2'), ['1440+480:60R']],
  ])('when %s', (_, edit, expected) => {
    expect(written(edit())).toEqual(expected);
  });
});

describe('song version 4', () => {
  test.each([lyricsSample, instrumentalSample])('a version 3 song upgrades unchanged except for its version: $meta.title', (sample) => {
    expect(SCHEMA_VERSION).toBe(4);
    const old = { ...structuredClone(sample), schemaVersion: 3 };
    expect(readSong(old)).toEqual({ status: 'ok', song: { ...old, schemaVersion: 4 } });
    expect(old.schemaVersion).toBe(3);
  });

  test('a held note is read back, and a newer version is refused', () => {
    const doc = song([end('a', true)], [note('b', 0, 480)]);
    expect(readSong(JSON.parse(JSON.stringify(doc)))).toEqual({ status: 'ok', song: doc });
    expect(readSong({ ...doc, schemaVersion: 5 })).toEqual({ status: 'newer', version: 5 });
  });
});
