import { formatChord, parseChord } from '@/music/chord';
import { countLetters } from '@/music/graphemes';
import {
  addChord, addLine, addSections, changeLineText, copy, deleteChord, joinLine, joinSection, move, moveChord,
  remove, renameSection, replaceChord, splitLine, splitSection, stepChord,
} from '@/song/edit';
import { instrumentalSample, lineFromMarkup, lyricsSample } from '@/song/samples';
import { songSchema, type Chord, type SongDoc } from '@/song/schema';

let counter = 0;
const newId = () => `new-${++counter}`;
const chord = (name: string): Chord => parseChord(name) as Chord;

/** Sections s1, s2…; lines s1-l1…; chords s1-l1-c1… */
const doc = (...sections: [label: string, lines: string[]][]): SongDoc => ({
  ...lyricsSample,
  sections: sections.map(([label, lines], s) => ({
    id: `s${s + 1}`,
    label,
    blocks: lines.map((markup, l) => lineFromMarkup(`s${s + 1}-l${l + 1}`, markup)),
  })),
});
const one = (...lines: string[]) => doc(['V', lines]);

/** Every line as [text, "Chord@at" in array order]. */
const lines = (song: SongDoc, section = 0) =>
  (song.sections[section]?.blocks ?? []).map((b) =>
    b.type === 'lyric' ? [b.text, b.chords.map((c) => `${formatChord(c.chord)}@${c.at}`).join(' ')] : [b.type, ''],
  );
const shape = (song: SongDoc) => song.sections.map((s) => [s.label, ...s.blocks.map((b) => (b.type === 'lyric' ? b.text : b.type))]);

describe('Editing lyrics under chords', () => {
  test.each([
    ['chords before the edit stay; later ones shift', '[Am]Hello [F]world', 'Hello big world', 'Am@0 F@10'],
    ["text typed directly before a chord's letter moves it", '[Am]Hello', 'Oh Hello', 'Am@3'],
    ['chord after the last letter stays when text is added', 'Hello[G]', 'Hello my', 'G@5'],
    ['deleted end: chord stays after the last letter', 'Hello[G]', 'Hel', 'G@3'],
    ['replaced end: chord stays after the last letter', 'abc[G]', 'abxyz', 'G@5'],
    ['chord in deleted text moves to the point of the edit', 'abc[C]defg', 'abfg', 'C@2'],
    ['chord in replaced text moves to the point of the edit', 'abc d[C]ef', 'abc xyz', 'C@4'],
    ['all text deleted: no chord is lost', '[C]ab[D]cd', '', 'C@0 D@0'],
    ['an emoji is one visible character', 'ab [C]cd', '👍🏽ab cd', 'C@4'],
    ['accented letters count as one', 'ab [C]cd', 'őűáab cd', 'C@6'],
  ])('%s', (_, before, text, expected) => {
    expect(lines(changeLineText(one(before), 's1-l1', text))).toEqual([[text, expected]]);
  });

  test('typed text is normalised to NFC', () => {
    const next = changeLineText(one('t[C]o'), 's1-l1', 'a\u0301to');
    expect(lines(next)).toEqual([['áto', 'C@2']]);
  });
});

describe('Splitting and joining lines', () => {
  test.each([
    ['spaces at the cut are removed; chords go with their letter', '[Am]Hello [F]world', 6, 'Hello', 'Am@0', 'world', 'F@0'],
    ['chord on a removed space after the cut goes to the new line', 'Hello[C] world', 5, 'Hello', '', 'world', 'C@0'],
    ['chord on a removed space before the cut stays above', 'Hello[C] world', 6, 'Hello', 'C@5', 'world', ''],
    ['only spaces follow: all chords stay above', 'ab[C] [D] [E]', 2, 'ab', 'C@2 D@2 E@2', '', ''],
    ['position counts visible characters', 'ő👍 [G]űz', 3, 'ő👍', '', 'űz', 'G@0'],
  ])('%s', (_, before, at, upper, upperChords, lower, lowerChords) => {
    expect(lines(splitLine(one(before), 's1-l1', at, newId))).toEqual([[upper, upperChords], [lower, lowerChords]]);
  });

  test.each([
    ['one space goes between words', '[Am]Hello', '[F]world', 'Hello world', 'Am@0 F@6'],
    ['no second space', 'Hello ', '[F]world', 'Hello world', 'F@6'],
    ['chord after the last letter goes to the first joined letter', 'Hello[G]', 'world', 'Hello world', 'G@6'],
    ['lower line without words: chords go after the last letter', 'Hello', '[C][D]', 'Hello', 'C@5 D@5'],
    ['upper line without words', '[C]', 'wo[D]rld', 'world', 'C@0 D@2'],
  ])('%s', (_, upper, lower, text, chords) => {
    expect(lines(joinLine(one(upper, lower), 's1-l2'))).toEqual([[text, chords]]);
  });

  test('the first line of a section cannot be joined', () => {
    const song = doc(['A', ['one']], ['B', ['two']]);
    expect(joinLine(song, 's2-l1')).toBe(song);
  });
});

describe('Placing chords', () => {
  const song = one('[C]one t[D]wo three');

  test('a new or moved chord goes after those in the same place', () => {
    expect(lines(addChord(song, 's1-l1', 0, chord('E'), newId))[0]?.[1]?.split(' ').filter((m) => m.endsWith('@0'))).toEqual(['C@0', 'E@0']);
    expect(lines(moveChord(song, 's1-l1-c1', 5))[0]?.[1]).toBe('D@5 C@5');
    expect(lines(addChord(one('ab'), 's1-l1', 2, chord('G'), newId))).toEqual([['ab', 'G@2']]);
  });

  test('replaceChord and deleteChord', () => {
    expect(lines(replaceChord(song, 's1-l1-c1', chord('F#m7/C#')))[0]?.[1]).toBe('F#m7/C#@0 D@5');
    expect(lines(deleteChord(song, 's1-l1-c1'))[0]?.[1]).toBe('D@5');
  });

  test.each([
    [5, -1, 4], [5, 1, 8], [4, -1, 0], [8, 1, 13], [13, -1, 8],
  ] as const)('a step from %i in direction %i lands on %i', (from, direction, to) => {
    const placed = addChord(one('one two three'), 's1-l1', from, chord('C'), () => 'x');
    expect(lines(stepChord(placed, 'x', direction))).toEqual([['one two three', `C@${to}`]]);
  });

  test('no step past either end', () => {
    const ends = one('[C]one two[D]');
    expect(stepChord(ends, 's1-l1-c1', -1)).toBe(ends);
    expect(stepChord(ends, 's1-l1-c2', 1)).toBe(ends);
  });

  test('in a line without words a step swaps neighbours', () => {
    const intro = one('[C][D][E]');
    expect(lines(stepChord(intro, 's1-l1-c2', -1))).toEqual([['', 'D@0 C@0 E@0']]);
    expect(lines(stepChord(intro, 's1-l1-c2', 1))).toEqual([['', 'C@0 E@0 D@0']]);
    expect(stepChord(intro, 's1-l1-c1', -1)).toBe(intro);
  });
});

describe('Lines and sections', () => {
  const song = doc(['A', ['a1', 'a2']], ['', ['b1']], ['C', ['c1', 'c2']]);
  const A = ['A', 'a1', 'a2'];
  const B = ['', 'b1'];
  const C = ['C', 'c1', 'c2'];

  test.each<[string, (s: SongDoc) => SongDoc, string[][]]>([
    ['swap with the neighbour', (s) => move(s, 's1-l1', 1), [['A', 'a2', 'a1'], B, C]],
    ['first line up to the end of the section above; empty unnamed one goes', (s) => move(s, 's2-l1', -1), [['A', 'a1', 'a2', 'b1'], C]],
    ['last line down to the start of the section below', (s) => move(s, 's1-l2', 1), [['A', 'a1'], ['', 'a2', 'b1'], C]],
    ['move a section', (s) => move(s, 's3', -1), [A, C, B]],
    ['copy a line directly below', (s) => copy(s, 's1-l1', newId), [['A', 'a1', 'a1', 'a2'], B, C]],
    ['copy a section directly below', (s) => copy(s, 's1', newId), [A, A, B, C]],
    ['remove the last line of an unnamed section', (s) => remove(s, 's2-l1'), [A, C]],
    ['a named section stays when empty', (s) => remove(remove(s, 's1-l1'), 's1-l2'), [['A'], B, C]],
    ['remove a section', (s) => remove(s, 's1'), [B, C]],
    ['split a section', (s) => splitSection(s, 's3-l2', newId), [A, B, ['C', 'c1'], ['', 'c2']]],
    ['join under an unnamed section keeps the lower name', (s) => joinSection(s, 's3'), [A, ['C', 'b1', 'c1', 'c2']]],
    ['join keeps the upper name', (s) => joinSection(s, 's2'), [['A', 'a1', 'a2', 'b1'], C]],
    ['rename', (s) => renameSection(s, 's2', 'Refrén'), [A, ['Refrén', 'b1'], C]],
    ['add an empty line', (s) => addLine(s, 's1', newId), [['A', 'a1', 'a2', ''], B, C]],
    ['add sections at the end', (s) => addSections(s, [{ id: 'z', label: 'Z', blocks: [] }]), [A, B, C, ['Z']]],
  ])('%s', (_, operation, expected) => {
    const next = operation(song);
    expect(shape(next)).toEqual(expected);
    expect(songSchema.safeParse(next).success).toBe(true);
  });

  test.each<[string, (s: SongDoc) => SongDoc]>([
    ['first section up', (s) => move(s, 's1', -1)],
    ['last section down', (s) => move(s, 's3', 1)],
    ['very first line up', (s) => move(s, 's1-l1', -1)],
    ['very last line down', (s) => move(s, 's3-l2', 1)],
    ['split at the first line of a section', (s) => splitSection(s, 's3-l1', newId)],
    ['join the first section', (s) => joinSection(s, 's1')],
    ['unknown id', (s) => remove(s, 'nothing')],
  ])("a change that can't be made returns the same song: %s", (_, operation) => {
    expect(operation(song)).toBe(song);
  });

  test('copying tab and piano blocks gives everything a new ID', () => {
    for (const id of ['s1', 's1-t', 's1-p']) {
      // The schema rejects any ID that is used twice.
      expect(songSchema.safeParse(copy(instrumentalSample, id, newId)).success).toBe(true);
    }
  });
});

test('property: every operation gives a valid song, keeps its input and loses no chord', () => {
  const freeze = <T>(value: T): T => {
    if (value && typeof value === 'object') Object.values(value).forEach(freeze);
    return Object.freeze(value);
  };
  const input = freeze(JSON.parse(JSON.stringify(lyricsSample)) as SongDoc);
  const chordIds = (s: SongDoc) => s.sections.flatMap((x) => x.blocks.flatMap((b) => (b.type === 'lyric' ? b.chords.map((c) => c.id) : [])));
  const check = (next: SongDoc, deleted: string[] = []) => {
    expect(songSchema.safeParse(next).error).toBeUndefined();
    const kept = new Set(chordIds(next));
    expect(chordIds(input).filter((id) => !kept.has(id) && !deleted.includes(id))).toEqual([]);
    expect(input).toEqual(lyricsSample);
  };

  check(addSections(input, [{ id: 'added', label: '', blocks: [] }]));
  for (const section of input.sections) {
    const own = section.blocks.flatMap((b) => (b.type === 'lyric' ? b.chords.map((c) => c.id) : []));
    check(renameSection(input, section.id, 'Új név'));
    check(addLine(input, section.id, newId));
    check(joinSection(input, section.id));
    check(copy(input, section.id, newId));
    check(remove(input, section.id), own);
    for (const direction of [-1, 1] as const) check(move(input, section.id, direction));
    for (const line of section.blocks) {
      if (line.type !== 'lyric') continue;
      const length = countLetters(line.text);
      for (const text of ['', 'ű', `${line.text} még`, `Ó ${line.text}`, line.text.slice(3), line.text.slice(0, -3)])
        check(changeLineText(input, line.id, text));
      for (let at = 0; at <= length; at += 1) {
        check(splitLine(input, line.id, at, newId));
        check(addChord(input, line.id, at, chord('C'), newId));
      }
      check(joinLine(input, line.id));
      check(splitSection(input, line.id, newId));
      check(copy(input, line.id, newId));
      check(remove(input, line.id), line.chords.map((c) => c.id));
      for (const direction of [-1, 1] as const) check(move(input, line.id, direction));
      for (const mark of line.chords) {
        check(replaceChord(input, mark.id, { text: 'N.C.' }));
        check(deleteChord(input, mark.id), [mark.id]);
        for (const at of [0, length]) check(moveChord(input, mark.id, at));
        for (const direction of [-1, 1] as const) check(stepChord(input, mark.id, direction));
      }
    }
  }
});
