import { makeDraft } from '@/listen/place';
import { songSchema, type Block, type Chord, type LyricLine, type SongDoc } from '@/song/schema';

type Kind = 'm' | '' | '7' | 'maj7' | 'sus4';
type Span = { from: number; to: number; pitch: number; kind: Kind };
type Sung = { line: string; from: number; to: number; letters: { at: number; time: number }[]; unsure: boolean };
type Choices = { simple: boolean; replace: boolean; key?: string };

const [C, D, E, F, G, A] = [0, 2, 4, 5, 7, 9];
const SONG_ID = '00000000-0000-4000-8000-000000000000';

const line = (id: string, text: string, chords: LyricLine['chords'] = []): LyricLine => ({ type: 'lyric', id, text, chords });
const tab = (id: string): Block => ({
  type: 'tab',
  id,
  timeSignature: { beats: 4, unit: 4 },
  tuning: [64, 59, 55, 50, 45, 40],
  measures: [{ id: `${id}m`, notes: [{ id: `${id}n`, tick: 0, durationTicks: 480, string: 1, fret: 0 }] }],
});
const song = (sections: Block[][], capo = 0): SongDoc => ({
  schemaVersion: 4,
  id: SONG_ID,
  meta: { title: 'T', kind: 'lyrics', timeSignature: { beats: 4, unit: 4 }, capo, links: [], notes: '' },
  sections: sections.map((blocks, i) => ({ id: `s${i}`, label: `Verse ${i + 1}`, blocks })),
});

const isLetter = (grapheme: string) => /\p{L}/u.test(grapheme);
const graphemes = (text: string) => Array.from(new Intl.Segmenter().segment(text), (part) => part.segment);
/** Where the syllables start, in words made of consonant + vowel only. */
function syllableStarts(text: string) {
  const all = graphemes(text);
  const starts: number[] = [];
  let count = 0;
  all.forEach((grapheme, at) => {
    if (!isLetter(grapheme)) count = 0;
    else if (count++ % 2 === 0) starts.push(at);
  });
  return starts;
}
/** A line that is sung: one time for each syllable; the vowel comes 0.1 s after its consonant. */
function sung(block: LyricLine, times: number[], unsure = false): Sung {
  const all = graphemes(block.text);
  const starts = syllableStarts(block.text);
  if (starts.length !== times.length) throw new Error(`wrong number of times for ${block.text}`);
  const letters = starts.flatMap((at, i) => {
    const time = times[i]!;
    return isLetter(all[at + 1] ?? '') ? [{ at, time }, { at: at + 1, time: time + 0.1 }] : [{ at, time }];
  });
  return { line: block.id, from: letters[0]!.time, to: letters[letters.length - 1]!.time, letters, unsure };
}
const tapped = (id: string, from: number): Sung => ({ line: id, from, to: from, letters: [], unsure: false });

/** Changes of [time, pitch, kind]; each chord sounds until the next one, the last until `end`. */
const changes = (end: number, ...list: [number, number, Kind?][]): Span[] =>
  list.map(([from, pitch, kind], i) => ({ from, to: list[i + 1]?.[0] ?? end, pitch, kind: kind ?? '' }));

function draft(input: SongDoc, passes: Sung[], heard: Span[], end: number, choices: Partial<Choices> = {}) {
  let next = 0;
  return makeDraft(input, passes, heard, end, { simple: true, replace: false, ...choices }, () => `new${next++}`);
}

const name = (chord: Chord) => ('text' in chord ? chord.text : chord.root + chord.suffix);
const blocksOf = (result: SongDoc) => result.sections.flatMap((section) => section.blocks);
const lineOf = (result: SongDoc, id: string) => blocksOf(result).find((block) => block.id === id) as LyricLine;
const chordsOf = (result: SongDoc, id: string) => lineOf(result, id).chords.map((mark) => [mark.at, name(mark.chord)]);
const shape = (result: SongDoc) =>
  result.sections.map((section) => ({
    label: section.label,
    lines: section.blocks.map((block) => (block.type === 'lyric' ? block.text : block.type)),
  }));

// Four syllables each, starting at 0, 2, 5 and 7; nine characters.
const A_LINE = line('a', 'bamo kitu');
const B_LINE = line('b', 'lana posi');
const one = () => song([[A_LINE]]);

test('the helper finds the syllables', () => {
  expect(syllableStarts('bamo kitu')).toEqual([0, 2, 5, 7]);
});

describe('chords above the words', () => {
  const times = [1, 2, 3, 4];
  const place = (...list: [number, number, Kind?][]) =>
    chordsOf(draft(one(), [sung(A_LINE, times)], changes(6, ...list), 6).song, 'a');

  test('a chord goes to the syllable that is sung when it changes', () => {
    expect(place([0.5, C], [2, F], [4, G])).toEqual([[0, 'C'], [2, 'F'], [7, 'G']]);
    expect(place([0.5, C], [2.5, F])).toEqual([[0, 'C'], [2, 'F']]);
  });

  test('a syllable that begins up to a quarter of a second later counts already', () => {
    expect(place([0.5, C], [2.75, F])).toEqual([[0, 'C'], [5, 'F']]);
    expect(place([0.5, C], [2.8, F])).toEqual([[0, 'C'], [5, 'F']]);
    expect(place([0.5, C], [2.7, F])).toEqual([[0, 'C'], [2, 'F']]);
  });

  test('every line begins with the chord that sounds there, even if it did not change', () => {
    const result = draft(song([[A_LINE, B_LINE]]), [sung(A_LINE, [1, 2, 3, 4]), sung(B_LINE, [5, 6, 7, 8])], changes(10, [0.5, C]), 10).song;
    expect(chordsOf(result, 'a')).toEqual([[0, 'C']]);
    expect(chordsOf(result, 'b')).toEqual([[0, 'C']]);
  });

  test('no chord heard: nothing is written', () => {
    const result = draft(one(), [sung(A_LINE, times)], [], 6).song;
    expect(shape(result)).toEqual(shape(one()));
    expect(chordsOf(result, 'a')).toEqual([]);
  });

  test('of two chords on one syllable, the one that sounds longer stays: the later one', () => {
    expect(place([0.5, C], [2, F], [2.3, G])).toEqual([[0, 'C'], [2, 'G']]);
  });

  test('of two chords on one syllable, the one that sounds longer stays: the earlier one', () => {
    const result = draft(one(), [sung(A_LINE, [1, 2, 5, 6])], changes(8, [0.5, C], [2, F], [4, G], [4.8, A]), 8).song;
    expect(chordsOf(result, 'a')).toEqual([[0, 'C'], [2, 'F'], [5, 'A']]);
  });

  test('a change more than a quarter of a second after the last letter goes after the last letter', () => {
    expect(place([0.5, C], [4.6, G])).toEqual([[0, 'C'], [9, 'G']]);
  });

  test('a change up to a quarter of a second after the last letter stays on the last syllable', () => {
    expect(place([0.5, C], [4.3, G])).toEqual([[0, 'C'], [7, 'G']]);
  });

  const two = (change: number) =>
    draft(song([[A_LINE, B_LINE]]), [sung(A_LINE, [1, 2, 3, 4]), sung(B_LINE, [7, 8, 9, 10])], changes(12, [0.5, C], [change, G]), 12).song;

  test('a second or more before the next line: after the last letter, and the next line begins with it', () => {
    const result = two(5.5);
    expect(chordsOf(result, 'a')).toEqual([[0, 'C'], [9, 'G']]);
    expect(chordsOf(result, 'b')).toEqual([[0, 'G']]);
  });

  test('less than a second before the next line: it belongs to that line only', () => {
    const result = two(6.4);
    expect(chordsOf(result, 'a')).toEqual([[0, 'C']]);
    expect(chordsOf(result, 'b')).toEqual([[0, 'G']]);
  });

  test('accented letters, also typed with a separate accent, count as one', () => {
    for (const text of ['bá mí kő', 'bá mí kő'.normalize('NFD')]) {
      const block = line('a', text);
      const result = draft(song([[block]]), [sung(block, [1, 2, 3])], changes(5, [0.5, C], [2, F], [3, G]), 5).song;
      expect(chordsOf(result, 'a')).toEqual([[0, 'C'], [3, 'F'], [6, 'G']]);
      expect(lineOf(result, 'a').text).toBe(text);
    }
  });

  test('an emoji counts as one character', () => {
    const block = line('a', 'ba 🎸 mo');
    const result = draft(song([[block]]), [sung(block, [1, 2])], changes(4, [0.5, C], [2, F]), 4).song;
    expect(chordsOf(result, 'a')).toEqual([[0, 'C'], [5, 'F']]);
  });

  test('the capo: a heard A is written as G with capo 2', () => {
    const result = draft(song([[A_LINE]], 2), [sung(A_LINE, times)], changes(6, [0.5, A]), 6).song;
    expect(chordsOf(result, 'a')).toEqual([[0, 'G']]);
  });

  test('simple chords, or as they were heard', () => {
    const heard = changes(6, [0.5, C, 'maj7'], [2, D, 'sus4'], [3, D], [4, E, 'm']);
    const passes = [sung(A_LINE, times)];
    expect(chordsOf(draft(one(), passes, heard, 6).song, 'a')).toEqual([[0, 'C'], [2, 'D'], [7, 'Em']]);
    expect(chordsOf(draft(one(), passes, heard, 6, { simple: false }).song, 'a')).toEqual([
      [0, 'Cmaj7'], [2, 'Dsus4'], [5, 'D'], [7, 'Em'],
    ]);
  });
});

describe('what is in the song already', () => {
  const old = line('a', 'bamo kitu', [{ id: 'old', at: 2, chord: { root: 'B', suffix: '' } }]);
  const heard = changes(10, [0.5, C]);
  const passes = [sung(old, [1, 2, 3, 4]), sung(B_LINE, [5, 6, 7, 8])];
  const input = () => song([[old, tab('t'), B_LINE]]);

  test('lines that have chords keep them; tabs and words are untouched', () => {
    const before = input();
    const result = draft(before, passes, heard, 10).song;
    expect(lineOf(result, 'a')).toEqual(old);
    expect(chordsOf(result, 'b')).toEqual([[0, 'C']]);
    expect(blocksOf(result)[1]).toEqual(tab('t'));
    expect(shape(result)).toEqual(shape(before));
    expect(before).toEqual(input());
    expect(songSchema.parse(result)).toEqual(result);
  });

  test('"Replace the chords" replaces them', () => {
    expect(chordsOf(draft(input(), passes, heard, 10, { replace: true }).song, 'a')).toEqual([[0, 'C']]);
  });
});

describe('a line that is sung more than once', () => {
  const run = (pitches: number[], unsure: boolean[] = []) => {
    const passes = pitches.map((_, i) => sung(A_LINE, [0, 1, 2, 3].map((s) => 1 + i * 5 + s), unsure[i] ?? false));
    const list = pitches.flatMap((pitch, i): [number, number][] => [[0.8 + i * 5, C], [2 + i * 5, pitch]]);
    return draft(one(), passes, changes(1 + pitches.length * 5, ...list), 1 + pitches.length * 5);
  };

  test('the most frequent chords count', () => {
    expect(chordsOf(run([F, G, G]).song, 'a')).toEqual([[0, 'C'], [2, 'G']]);
  });
  test('in a tie, the first ones', () => {
    expect(chordsOf(run([F, G]).song, 'a')).toEqual([[0, 'C'], [2, 'F']]);
  });
  test('unsure times only count when there are no others', () => {
    expect(chordsOf(run([F, F, G], [true, true, false]).song, 'a')).toEqual([[0, 'C'], [2, 'G']]);
  });
  test('with only unsure times they count, and the line is marked', () => {
    const result = run([F], [true]);
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'C'], [2, 'F']]);
    expect(result.unsure).toEqual(['a']);
    expect(run([F]).unsure).toEqual([]);
  });
});

describe('lines that were not found', () => {
  test('a line that is not sung gets no chords and is marked', () => {
    const result = draft(song([[A_LINE, B_LINE]]), [sung(A_LINE, [1, 2, 3, 4])], changes(6, [0.5, C]), 6);
    expect(chordsOf(result.song, 'b')).toEqual([]);
    expect(result.missing).toEqual(['b']);
    expect(result.spread).toEqual([]);
  });

  test('lines without words and lines with a digit are not missed', () => {
    const input = song([[A_LINE, line('empty', ''), line('twice', '(2x)'), tab('t')]]);
    expect(draft(input, [sung(A_LINE, [1, 2, 3, 4])], changes(6, [0.5, C]), 6).missing).toEqual([]);
  });

  test('a tapped line: syllables 0.3 seconds apart, and it is marked', () => {
    // Syllables at 10, 10.3, 10.6 and 10.9.
    const result = draft(one(), [tapped('a', 10)], changes(13, [9.8, C], [10.6, F]), 13);
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'C'], [5, 'F']]);
    expect(result.spread).toEqual(['a']);
    expect(result.missing).toEqual([]);
  });

  test('a tapped line: closer when the next line begins earlier', () => {
    // Syllables at 10, 10.2, 10.4 and 10.6.
    const result = draft(
      song([[A_LINE, B_LINE]]),
      [tapped('a', 10), tapped('b', 10.8)],
      changes(14, [9.8, C], [10.6, F]),
      14,
    );
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'C'], [7, 'F']]);
    expect(result.spread).toEqual(['a', 'b']);
  });
});

describe('parts without singing', () => {
  const first = (start: number) => sung(A_LINE, [0, 1, 2, 3].map((s) => start + s));
  const second = (start: number) => sung(B_LINE, [0, 1, 2, 3].map((s) => start + s));
  const added = (result: SongDoc, known: string[] = ['a', 'b']) =>
    blocksOf(result).filter((block) => !known.includes(block.id)) as LyricLine[];

  test('a long beginning with a chord is a section named Intro', () => {
    const result = draft(one(), [first(12)], changes(17, [2, G]), 17);
    expect(shape(result.song)).toEqual([
      { label: 'Intro', lines: [''] },
      { label: 'Verse 1', lines: ['bamo kitu'] },
    ]);
    const intro = result.song.sections[0]!.blocks[0] as LyricLine;
    expect(chordsOf(result.song, intro.id)).toEqual([[0, 'G']]);
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'G']]);
    expect(result.timing.taps.find((tap) => tap.line === intro.id)?.at).toBeCloseTo(2);
    expect(songSchema.parse(result.song)).toEqual(result.song);
  });

  test('three chords are enough, however short the part is', () => {
    const result = draft(one(), [first(6)], changes(11, [0.5, C], [2, F], [3.5, G]), 11);
    expect(result.song.sections[0]!.label).toBe('Intro');
    expect(chordsOf(result.song, added(result.song)[0]!.id)).toEqual([[0, 'C'], [0, 'F'], [0, 'G']]);
  });

  test('two chords in a short part are not enough', () => {
    const result = draft(one(), [first(6)], changes(11, [0.5, C], [3, F]), 11);
    expect(shape(result.song)).toEqual(shape(one()));
  });

  test('a long part in which no chord begins gets nothing', () => {
    const result = draft(song([[A_LINE, B_LINE]]), [first(1), second(30)], changes(35, [0.5, C]), 35);
    expect(shape(result.song)).toEqual(shape(song([[A_LINE, B_LINE]])));
  });

  test('a part of less than 8 seconds with one chord: it goes after the last letter', () => {
    const result = draft(song([[A_LINE, B_LINE]]), [first(1), second(11)], changes(16, [0.5, C], [7, G]), 16);
    expect(shape(result.song)).toEqual(shape(song([[A_LINE, B_LINE]])));
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'C'], [9, 'G']]);
  });

  test('the part is counted from the start of the last letter before it', () => {
    // Last letter at 4.1, next line at 12.6: 8.5 seconds.
    const result = draft(song([[A_LINE, B_LINE]]), [first(1), second(12.6)], changes(18, [0.5, C], [7, G]), 18);
    expect(added(result.song)).toHaveLength(1);
  });

  test('between two lines of a section: a line without a name', () => {
    const result = draft(song([[A_LINE, B_LINE]]), [first(1), second(30)], changes(35, [0.5, C], [12, G]), 35);
    expect(shape(result.song)).toEqual([{ label: 'Verse 1', lines: ['bamo kitu', '', 'lana posi'] }]);
    expect(chordsOf(result.song, added(result.song)[0]!.id)).toEqual([[0, 'G']]);
    expect(chordsOf(result.song, 'b')).toEqual([[0, 'G']]);
  });

  test('after the last line of a section: a section named Interlude below it', () => {
    const result = draft(song([[A_LINE], [B_LINE]]), [first(1), second(30)], changes(35, [0.5, C], [12, G]), 35);
    expect(shape(result.song)).toEqual([
      { label: 'Verse 1', lines: ['bamo kitu'] },
      { label: 'Interlude', lines: [''] },
      { label: 'Verse 2', lines: ['lana posi'] },
    ]);
  });

  test('after the last line that is sung: a section named Outro at the end of the song', () => {
    const result = draft(one(), [first(1)], changes(40, [0.5, C], [20, G]), 40);
    expect(shape(result.song)).toEqual([
      { label: 'Verse 1', lines: ['bamo kitu'] },
      { label: 'Outro', lines: [''] },
    ]);
    expect(chordsOf(result.song, added(result.song)[0]!.id)).toEqual([[0, 'G']]);
  });

  test('the same place never gets a second one', () => {
    const passes = [first(1), first(30), second(60)];
    const result = draft(song([[A_LINE], [B_LINE]]), passes, changes(65, [0.5, C], [12, G], [28, C], [42, G]), 65);
    expect(result.song.sections.map((section) => section.label)).toEqual(['Verse 1', 'Interlude', 'Verse 2']);
    expect(result.song.sections[1]!.blocks).toHaveLength(1);
  });

  test('a line of chords that stands there gets the time, and nothing is added', () => {
    const chordLine = line('c', '', [{ id: 'x', at: 0, chord: { root: 'E', suffix: 'm' } }]);
    const input = song([[chordLine, A_LINE]]);
    const result = draft(input, [first(12)], changes(17, [2, G]), 17);
    expect(shape(result.song)).toEqual(shape(input));
    expect(lineOf(result.song, 'c')).toEqual(chordLine);
    const tap = result.timing.taps.find((entry) => entry.line === 'c');
    expect(tap?.at).toBeLessThan(12);
  });

  test('a tab that stands there gets the time, and nothing is added', () => {
    const input = song([[A_LINE, tab('t'), B_LINE]]);
    const result = draft(input, [first(1), second(30)], changes(35, [0.5, C], [12, G]), 35);
    expect(shape(result.song)).toEqual(shape(input));
    expect(blocksOf(result.song)[1]).toEqual(tab('t'));
    const at = result.timing.taps.find((entry) => entry.line === 't')?.at;
    expect(at).toBeGreaterThan(4);
    expect(at).toBeLessThan(30);
  });
});

describe('the times', () => {
  const ids = (result: ReturnType<typeof draft>) => lineOf(result.song, 'a').chords.map((mark) => mark.id);

  test('lines and chords get the times of a tap along; a chord at the start shares the tap of the line', () => {
    const result = draft(one(), [sung(A_LINE, [1, 2, 3, 4])], changes(6, [1, C], [3, F]), 6);
    const [start, later] = ids(result);
    expect(result.timing.taps).toEqual([
      { at: 1, line: 'a', chord: start },
      { at: 3, chord: later },
    ]);
    expect(result.timing.end).toBe(6);
  });

  test('a line that is played twice has two times', () => {
    const passes = [sung(A_LINE, [1, 2, 3, 4]), sung(A_LINE, [5, 6, 7, 8])];
    const result = draft(one(), passes, changes(10, [1, C]), 10);
    expect(result.timing.taps.filter((tap) => tap.line === 'a').map((tap) => tap.at)).toEqual([1, 5]);
  });

  test('a repeat with other chords: a chord gets the time of its syllable, one after the last letter none', () => {
    const passes = [sung(A_LINE, [1, 2, 3, 4]), sung(A_LINE, [11, 12, 13, 14])];
    const result = draft(one(), passes, changes(20, [1, C], [3, F], [6, G], [11, C], [12, D]), 20);
    expect(chordsOf(result.song, 'a')).toEqual([[0, 'C'], [5, 'F'], [9, 'G']]);
    const [, middle, last] = ids(result);
    expect(result.timing.taps.filter((tap) => tap.chord === middle).map((tap) => tap.at)).toEqual([3, 13]);
    expect(result.timing.taps.filter((tap) => tap.chord === last).map((tap) => tap.at)).toEqual([6]);
  });
});

describe('thousands of random songs', () => {
  function seeded(seed: number) {
    let state = seed >>> 0;
    return (below: number) => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
    };
  }
  const NAMES: Record<number, string> = { [C]: 'C', [D]: 'D', [E]: 'E', [F]: 'F', [G]: 'G', [A]: 'A' };
  const PITCHES = [C, D, E, F, G, A];

  function make(seed: number) {
    const random = seeded(seed);
    const word = () => Array.from({ length: 1 + random(3) }, () => 'bdklmnptr'[random(9)]! + 'aiou'[random(4)]!).join('');
    let ids = 0;
    const sections: Block[][] = Array.from({ length: 1 + random(3) }, () =>
      Array.from({ length: 1 + random(4) }, (): Block => line(`l${ids++}`, Array.from({ length: 1 + random(3) }, word).join(' '))),
    );
    if (random(4) === 0) sections[random(sections.length)]!.push(tab('t'));
    const order: number[] = [];
    sections.forEach((_, i) => {
      order.push(i);
      while (random(3) === 0 && order.length < 9) order.push(random(i + 1));
    });

    // Syllables 0.4 s apart, counted in tenths so that the times are clean.
    let tenths = 4;
    const passes = order.flatMap((s) =>
      sections[s]!.flatMap((block) => {
        if (block.type !== 'lyric') return [];
        const times = syllableStarts(block.text).map(() => {
          const time = tenths / 10;
          tenths += 4;
          return time;
        });
        return [{ block, times }];
      }),
    );
    const end = tenths / 10 + 1;
    const all = passes.flatMap((pass) => pass.times);
    const list: [number, number][] = [[0, PITCHES[random(6)]!]];
    for (const time of all) {
      if (time - list[list.length - 1]![0] < 0.6 || random(3) !== 0) continue;
      const others = PITCHES.filter((pitch) => pitch !== list[list.length - 1]![1]);
      list.push([time, others[random(others.length)]!]);
    }
    const heard = changes(end, ...list);
    return { input: song(sections), passes, heard, end };
  }

  /** What one time that a line is sung says, by the rules. */
  function expected({ block, times }: { block: LyricLine; times: number[] }, heard: Span[]) {
    const starts = syllableStarts(block.text);
    const marks: [number, string][] = [];
    times.forEach((time, i) => {
      const sounding = heard.find((span) => span.from <= time && time < span.to)!;
      if (i === 0 || sounding.from === time) marks.push([starts[i]!, NAMES[sounding.pitch]!]);
    });
    return marks;
  }

  test('the rules hold in 3000 songs', () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const { input, passes, heard, end } = make(seed);
      const before = JSON.stringify(input);
      const result = draft(
        input,
        passes.map((pass) => sung(pass.block, pass.times)),
        heard,
        end,
      );
      const problems: string[] = [];
      const bare = (blocks: Block[]) => blocks.map((block) => (block.type === 'lyric' ? { ...block, chords: [] } : block));
      if (JSON.stringify(input) !== before) problems.push('the input was changed');
      // No part is without singing, so nothing may be added either.
      if (JSON.stringify(bare(blocksOf(result.song))) !== JSON.stringify(bare(blocksOf(input)))) problems.push('words or blocks changed');
      if (!songSchema.safeParse(result.song).success) problems.push('the song is not valid');
      for (const block of blocksOf(result.song)) {
        if (block.type !== 'lyric') continue;
        const own = passes.filter((pass) => pass.block.id === block.id).map((pass) => JSON.stringify(expected(pass, heard)));
        if (own.length === 0) continue;
        const places = [...syllableStarts(block.text), graphemes(block.text).length];
        const marks = block.chords.map((mark): [number, string] => [mark.at, name(mark.chord)]);
        if (marks.some(([at]) => !places.includes(at))) problems.push(`${block.id}: a chord inside a syllable`);
        if (marks[0]?.[0] !== 0) problems.push(`${block.id}: no chord at 0`);
        // Only where one reading is the same for every time, or for most of them.
        const winner = own.find((one) => own.filter((other) => other === one).length * 2 > own.length);
        if (winner && JSON.stringify(marks) !== winner) problems.push(`${block.id}: ${JSON.stringify(marks)} instead of ${winner}`);
      }
      const taps = result.timing.taps.map((tap) => tap.at);
      if (taps.some((at, i) => i > 0 && at < taps[i - 1]!)) problems.push('the times go down');
      if (problems.length) expect({ seed, problems, input: before, heard }).toEqual({ seed, problems: [] });
    }
  }, 20000);
});
