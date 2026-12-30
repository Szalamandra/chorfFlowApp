// Written from "Music files" and "Piano notes: held notes" in PLAN.md, not from the code. All music here is invented.
import { suggestHands, toSections, type Choices, type Score } from '@/import/score';
import { addImported, detailsFrom, firstBars } from '@/import/to-song';
import { createSong, readDetails } from '@/song/details';
import { lyricsSample } from '@/song/samples';
import { songSchema, ticksPerMeasure, type PianoBlock, type Section, type TimeSignature } from '@/song/schema';

type Part = Score['parts'][number];
type Note = Part['notes'][number];

const fourFour: TimeSignature = { beats: 4, unit: 4 };
const threeFour: TimeSignature = { beats: 3, unit: 4 };
const ids = () => {
  let count = 0;
  return () => `new${++count}`;
};
const note = (start: number, end: number, midi = 60): Note => ({ start, end, midi });
const part = (id: string, notes: Note[], name = 'Piano', instrument = id): Part => ({ id, name, instrument, notes });
const bars = (count: number, timeSignature = fourFour, label: string | null = null): Score['bars'] =>
  Array.from({ length: count }, (_, i) => ({ timeSignature, label: i === 0 ? label : null }));
const pianos = (sections: readonly Section[]) => sections.flatMap((s) => s.blocks).filter((b): b is PianoBlock => b.type === 'piano');
/** Each bar as "tick+length:key hand", with "~" for held. */
const written = ({ measures }: PianoBlock) =>
  measures.map((m) =>
    [...m.notes]
      .sort((a, b) => a.tick - b.tick || a.midi - b.midi)
      .map((n) => `${n.tick}+${n.durationTicks}:${n.midi}${n.hand}${n.held ? '~' : ''}`)
      .join(' '),
  );
const asSong = (sections: Section[]) => ({ ...lyricsSample, sections });
const valid = (sections: Section[]) => expect(songSchema.safeParse(asSong(sections)).error?.issues).toBeUndefined();

describe('suggestHands', () => {
  const high = [note(0, 480, 72)];
  const low = [note(0, 480, 48)];

  test('two staves of one instrument: right and left', () => {
    expect(suggestHands([part('a', high, 'Piano', 'x'), part('b', low, 'Piano', 'x')])).toEqual({ a: 'R', b: 'L' });
  });

  test.each([['Piano (right)', 'Piano (left)'], ['Piano right', 'Piano left']])('names that differ only in right and left: %s', (right, left) => {
    expect(suggestHands([part('a', low, left), part('b', high, right)])).toEqual({ b: 'R', a: 'L' });
  });

  test.each([
    ['both sides of middle C', [note(0, 480, 59), note(480, 960, 60)], 'split'],
    ['only from C4 up', [note(0, 480, 60)], 'R'],
    ['only below C4', [note(0, 480, 59)], 'L'],
  ])('one part, %s', (_, notes, choice) => {
    expect(suggestHands([part('a', notes)])).toEqual({ a: choice });
  });

  const solo = (id: string, name: string) => part(id, high, name);
  const pair = (id: string, name: string) => [part(`${id}1`, high, name, id), part(`${id}2`, low, name, id)];

  test.each<[string, Part[], Choices]>([
    ['the first piano with two staves', [...pair('h', 'Harp'), solo('s', 'Piano'), ...pair('p', 'Piano')], { h1: 'out', h2: 'out', s: 'out', p1: 'R', p2: 'L' }],
    ['else the first instrument with two staves', [solo('s', 'Piano'), ...pair('h', 'Harp'), ...pair('o', 'Organ')], { s: 'out', h1: 'R', h2: 'L', o1: 'out', o2: 'out' }],
    ['else the first piano', [solo('f', 'Flute'), solo('p', 'Grand Piano')], { f: 'out', p: 'R' }],
  ])('several instruments: %s', (_, parts, expected) => {
    expect(suggestHands(parts)).toMatchObject(expected);
  });

  test('several instruments without a piano: the first one', () => {
    const choices = suggestHands([solo('f', 'Flute'), solo('c', 'Cello')]);
    expect(choices.f).not.toBe('out');
    expect(choices.c).toBe('out');
  });
});

describe('toSections', () => {
  const make = (parts: Part[], choices: Choices, list = bars(1)) => toSections({ bars: list, parts }, choices, ids());

  test('a split part: notes from C4 up are for the right hand', () => {
    const { sections } = make([part('a', [note(0, 480, 59), note(0, 480, 60)])], { a: 'split' });
    expect(pianos(sections).map(written)).toEqual([['0+480:59L 0+480:60R']]);
    valid(sections);
  });

  test('a part that is left out', () => {
    const { sections } = make([part('a', [note(0, 480, 72)]), part('b', [note(0, 480, 48)])], { a: 'out', b: 'L' });
    expect(pianos(sections).map(written)).toEqual([['0+480:48L']]);
  });

  test('when two parts play the same key together, the longer note stays', () => {
    const { sections } = make([part('a', [note(0, 480)]), part('b', [note(0, 960)])], { a: 'R', b: 'L' });
    expect(pianos(sections).map(written)).toEqual([['0+960:60L']]);
  });

  test('a key pressed again ends the first note there', () => {
    const { sections } = make([part('a', [note(0, 960), note(480, 1440)])], { a: 'R' });
    expect(pianos(sections).map(written)).toEqual([['0+480:60R 480+960:60R']]);
    valid(sections);
  });

  test('a note over bar lines becomes held notes', () => {
    const { sections } = make([part('a', [note(1440, 4320)])], { a: 'R' }, bars(3));
    expect(pianos(sections).map(written)).toEqual([['1440+480:60R~', '0+1920:60R~', '0+480:60R']]);
    valid(sections);
  });

  test.each([
    ['a new time signature', [...bars(1), ...bars(1, threeFour)]],
    ['a named section', [...bars(1), ...bars(1, fourFour, 'Chorus')]],
  ])('%s begins a new part, where the note is played again, and that is said', (_, list) => {
    const { sections, notes } = make([part('a', [note(1440, 2400)])], { a: 'R' }, list);
    expect(pianos(sections).map(written)).toEqual([['1440+480:60R'], ['0+480:60R']]);
    expect(notes).not.toHaveLength(0);
    valid(sections);
  });

  test('sections have the names of the file', () => {
    const { sections } = make([part('a', [note(0, 480), note(1920, 2400)])], { a: 'R' }, [...bars(1, fourFour, 'A'), ...bars(1, fourFour, 'B')]);
    expect(sections.map((s) => s.label)).toEqual(['A', 'B']);
  });

  test('200 random scores: joining the held pieces gives back the notes', () => {
    let seed = 20261229;
    const random = (most: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % most;
    };
    const meters: TimeSignature[] = [fourFour, threeFour, { beats: 6, unit: 8 }, { beats: 7, unit: 8 }, { beats: 2, unit: 2 }];
    for (let round = 0; round < 200; round++) {
      const meter = meters[random(meters.length)]!;
      const barLength = ticksPerMeasure(meter);
      const count = 1 + random(6);
      const end = count * barLength;
      const notesFor = (lowest: number) =>
        Array.from({ length: 4 }, (_, k) => lowest + k).flatMap((key) => {
          const list: Note[] = [];
          for (let at = random(8) * 120; at < end; ) {
            const to = Math.min(end, at + (1 + random(random(3) === 0 ? 40 : 8)) * 120);
            list.push(note(at, to, key));
            at = to + (random(3) === 0 ? 0 : random(8) * 120);
          }
          return list;
        });
      const parts = [part('r', notesFor(64)), part('l', notesFor(40))];
      const { sections } = toSections({ bars: bars(count, meter), parts }, { r: 'R', l: 'L' }, ids());
      valid(sections);

      const [block, ...others] = pianos(sections);
      expect(others).toHaveLength(0);
      const found: string[] = [];
      const used = new Set<string>();
      block?.measures.forEach((measure, bar) => {
        for (const first of measure.notes) {
          if (used.has(first.id)) continue;
          let last = first;
          let at = bar;
          while (last.held && last.tick + last.durationTicks === barLength) {
            const next = block.measures[at + 1]?.notes.find((n) => n.tick === 0 && n.midi === last.midi && n.hand === last.hand);
            if (!next) break;
            used.add(next.id);
            last = next;
            at++;
          }
          found.push(`${bar * barLength + first.tick}-${at * barLength + last.tick + last.durationTicks}:${first.midi}${first.hand}`);
        }
      });
      const given = parts.flatMap((p) => p.notes.map((n) => `${n.start}-${n.end}:${n.midi}${p.id.toUpperCase()}`));
      expect(found.sort()).toEqual(given.sort());
    }
  });
});

const score = (more: Partial<Score> = {}): Score => ({
  title: 'Kék ablak',
  composer: 'Kitalált Kata',
  key: 'Bm',
  bpm: 92,
  bars: bars(1, threeFour),
  parts: [],
  notes: [],
  ...more,
});

describe('detailsFrom', () => {
  test('title, composer as the artist, key, BPM and the first time signature', () => {
    const form = detailsFrom(score({ bars: [...bars(1, threeFour), ...bars(1)] }), 'file.mid', 'hungarian');
    expect(form).toMatchObject({ kind: 'instrumental', title: 'Kék ablak', artist: 'Kitalált Kata', key: 'Hm', bpm: '92', timeSignature: '3/4', capo: 0 });
    expect(readDetails(form, 'hungarian')).toMatchObject({ details: { key: 'Bm', bpm: 92, timeSignature: threeFour } });
  });

  test.each(['My piece.mid', 'My piece.musicxml', 'My piece.mxl'])('without a title, named after the file %s', (file) => {
    const form = detailsFrom(score({ title: null, composer: null, key: null, bpm: null }), file, 'english');
    expect(form).toMatchObject({ title: 'My piece', artist: '', key: '', bpm: '' });
  });
});

const threeBars = () => toSections({ bars: [...bars(2, fourFour, 'A'), ...bars(1, fourFour, 'B')], parts: [part('a', [note(0, 480), note(3840, 4320)])] }, { a: 'R' }, ids()).sections;

describe('firstBars', () => {
  test.each([1, 2, 3, 9])('at most %i bars', (most) => {
    const all = pianos(threeBars()).flatMap((b) => b.measures);
    expect(pianos(firstBars(threeBars(), most)).flatMap((b) => b.measures)).toEqual(all.slice(0, most));
  });
});

describe('addImported', () => {
  const imported = (label: string | null) => toSections({ bars: bars(1, fourFour, label), parts: [part('a', [note(0, 480, 64)])] }, { a: 'R' }, ids()).sections;
  const song = createSong(lyricsSample.id, lyricsSample.meta, [
    { id: 'one', label: 'One', blocks: [{ type: 'lyric', id: 'l1', text: 'first', chords: [] }, { type: 'lyric', id: 'l2', text: 'second', chords: [] }] },
    { id: 'two', label: 'Two', blocks: [{ type: 'lyric', id: 'l3', text: 'third', chords: [] }] },
  ]);
  const before = JSON.stringify(song);
  const shape = (sections: Section[]) => sections.map((s) => `${s.label}: ${s.blocks.map((b) => (b.type === 'lyric' ? b.id : b.type)).join(' ')}`);
  const check = (chosen: string | null, label: string | null, expected: string[]) => {
    const next = addImported(song, chosen, imported(label), 0);
    expect(shape(next.sections)).toEqual(expected);
    expect(next.meta).toEqual(song.meta);
    expect(songSchema.safeParse(next).success).toBe(true);
    expect(JSON.stringify(song)).toBe(before);
  };

  test('without section names, the notes go below the chosen line', () => {
    check('l1', null, ['One: l1 piano l2', 'Two: l3']);
  });

  test('with section names, new sections follow the section of the chosen line', () => {
    check('l1', 'New', ['One: l1 l2', 'New: piano', 'Two: l3']);
  });

  test('with section names and no chosen line, they go at the end', () => {
    check(null, 'New', ['One: l1 l2', 'Two: l3', 'New: piano']);
  });

  test('without names and no chosen line, a new section at the end', () => {
    check(null, null, ['One: l1 l2', 'Two: l3', ': piano']);
  });

  test.each([-3, 0, 2])('the notes are read in the key on the screen (transpose %i)', (transpose) => {
    const next = addImported(song, null, imported(null), transpose);
    expect(pianos(next.sections)[0]!.measures[0]!.notes[0]!.midi).toBe(64 - transpose);
  });
});
