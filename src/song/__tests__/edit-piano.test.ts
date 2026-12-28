// Written from the "Song model", "Limits", "Timing", "Undo", "Guitar tabs" and "Piano notes" rules in PLAN.md, not from the code.
import { stepStarts, stepTicks } from '@/music/steps';
import { addBar, clearBar, copyBar, deleteBar } from '@/song/edit-bars';
import {
  addPiano, deleteNotes, findPiano, newPiano, nextTime, notesAt, stepNotes, tapKey, timeBefore,
} from '@/song/edit-piano';
import { change, redo, startHistory, undo } from '@/song/history';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import { songSchema, ticksPerMeasure, type PianoBlock, type SongDoc, type TimeSignature } from '@/song/schema';

type Note = PianoBlock['measures'][number]['notes'][number];
type Hand = 'L' | 'R';
type Step = 4 | 8 | 16;

const fourFour: TimeSignature = { beats: 4, unit: 4 };
const threeFour: TimeSignature = { beats: 3, unit: 4 };
const sixEight: TimeSignature = { beats: 6, unit: 8 };
const sevenEight: TimeSignature = { beats: 7, unit: 8 };
const meters: [string, TimeSignature][] = [['4/4', fourFour], ['3/4', threeFour], ['6/8', sixEight], ['7/8', sevenEight]];
const steps: Step[] = [4, 8, 16];
const meterSteps = meters.flatMap(([name, meter]) => steps.map((step): [string, Step, TimeSignature] => [name, step, meter]));

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

const ids = (prefix = 'x') => {
  let count = 0;
  return () => `${prefix}${++count}`;
};

const note = (id: string, tick: number, midi: number, durationTicks = 480, hand: Hand = 'R'): Note => ({
  id,
  tick,
  durationTicks,
  midi,
  hand,
});

const pianoBlock = (id: string, bars: Note[][], timeSignature = fourFour): PianoBlock => ({
  type: 'piano',
  id,
  timeSignature: { ...timeSignature },
  measures: bars.map((notes, i) => ({ id: `${id}-m${i + 1}`, notes })),
});

/** Sections s1 (lines l1, l2), s2 (piano P, line l3, piano Q, tab T) and s3 (empty). Frozen all the way down. */
function songWith(bars: Note[][] = [[], []], meter = fourFour): SongDoc {
  return freeze({
    ...structuredClone(lyricsSample),
    meta: { ...structuredClone(lyricsSample.meta), timeSignature: { ...meter } },
    sections: [
      { id: 's1', label: 'Verse', blocks: [lineFromMarkup('l1', '[Am]One'), lineFromMarkup('l2', 'two')] },
      {
        id: 's2',
        label: '',
        blocks: [
          pianoBlock('P', bars, meter),
          lineFromMarkup('l3', 'three'),
          pianoBlock('Q', [[note('q1', 0, 60)]], meter),
          {
            type: 'tab' as const,
            id: 'T',
            timeSignature: { ...meter },
            tuning: [64, 59, 55, 50, 45, 40],
            measures: [{ id: 'T-m1', notes: [{ id: 'T-n1', tick: 0, durationTicks: 240, string: 1, fret: 3 }] }],
          },
        ],
      },
      { id: 's3', label: 'Empty', blocks: [] },
    ],
  });
}

const pianoIn = (song: SongDoc, id = 'P') => {
  const found = song.sections.flatMap((s) => s.blocks).find((b) => b.id === id);
  if (found?.type !== 'piano') throw new Error(`no piano ${id}`);
  return found;
};

/** Each bar as "hand midi:tick+length", in order of time and then pitch. */
const bars = (song: SongDoc, id = 'P') =>
  pianoIn(song, id).measures.map((m) =>
    [...m.notes]
      .sort((a, b) => a.tick - b.tick || a.midi - b.midi)
      .map((n) => `${n.hand}${n.midi}:${n.tick}+${n.durationTicks}`)
      .join(' '),
  );

const noteIn = (song: SongDoc, id: string) => pianoIn(song).measures.flatMap((m) => m.notes).find((n) => n.id === id);
const place = (tick: number, hand: Hand = 'R', bar = 1) => ({ barId: `P-m${bar}`, tick, hand });
const fresh = ids('f');
const tap = (song: SongDoc, tick: number, midi: number, { hand = 'R' as Hand, length = 480, bar = 1, newId = fresh } = {}) =>
  freeze(tapKey(song, 'P', place(tick, hand, bar), midi, length, newId));
const valid = (song: SongDoc) => expect(songSchema.safeParse(song).error?.issues ?? []).toEqual([]);

test('the fixture of these tests is a valid song', () => valid(songWith([[note('a', 0, 60)], []])));

describe('a new part: "New parts, bars and copies follow the rules of the guitar tabs"', () => {
  test.each(meters)('%s: four empty bars with the time signature, and new IDs', (_name, meter) => {
    const made: string[] = [];
    const next = ids();
    const given = freeze({ ...meter });
    const piano = newPiano(given, () => {
      made.push(next());
      return made[made.length - 1]!;
    });
    expect(piano).toEqual({ type: 'piano', id: piano.id, timeSignature: meter, measures: piano.measures });
    expect(piano.measures.map((m) => m.notes)).toEqual([[], [], [], []]);
    const used = [piano.id, ...piano.measures.map((m) => m.id)];
    expect(new Set(used).size).toBe(5);
    for (const id of used) expect(made).toContain(id);
  });

  const isNew = (song: SongDoc, id: string) => !['l1', 'l2', 'l3', 'P', 'Q', 'T'].includes(id) && !JSON.stringify(song).includes(`"${id}"`);

  test.each([
    ['below the chosen line', 'l1', [['l1', 'NEW', 'l2'], ['P', 'l3', 'Q', 'T'], []]],
    ['below the last line of a section', 'l2', [['l1', 'l2', 'NEW'], ['P', 'l3', 'Q', 'T'], []]],
    ['below the chosen tab', 'T', [['l1', 'l2'], ['P', 'l3', 'Q', 'T', 'NEW'], []]],
    ['below the chosen part', 'P', [['l1', 'l2'], ['P', 'NEW', 'l3', 'Q', 'T'], []]],
    ['to the end of the chosen section', 's1', [['l1', 'l2', 'NEW'], ['P', 'l3', 'Q', 'T'], []]],
    ['into an empty chosen section', 's3', [['l1', 'l2'], ['P', 'l3', 'Q', 'T'], ['NEW']]],
    ['into a new section when nothing is chosen', null, [['l1', 'l2'], ['P', 'l3', 'Q', 'T'], [], ['NEW']]],
  ])('goes %s', (_name, chosen, expected) => {
    const song = songWith([[], []], sixEight);
    const next = freeze(addPiano(song, chosen, ids('n')));
    const layout = next.sections.map((s) => s.blocks.map((b) => (isNew(song, b.id) ? 'NEW' : b.id)));
    expect(layout).toEqual(expected);
    const added = next.sections.flatMap((s) => s.blocks).find((b) => isNew(song, b.id))!;
    const piano = pianoIn(next, added.id);
    expect(piano.timeSignature).toEqual(sixEight);
    expect(piano.measures.map((m) => m.notes)).toEqual([[], [], [], []]);
    valid(next); // every ID is unique
    // Everything that was there stays the same object.
    song.sections.forEach((section, i) => {
      if (!next.sections[i]!.blocks.includes(added)) expect(next.sections[i]).toBe(section);
      for (const block of section.blocks) expect(next.sections[i]!.blocks).toContain(block);
    });
  });
});

describe('finding parts and notes', () => {
  const song = songWith([
    [note('a', 0, 60, 960), note('b', 0, 48, 480, 'L'), note('c', 480, 64), note('d', 0, 67, 120)],
    [note('e', 0, 60)],
  ]);

  test('findPiano', () => {
    expect(findPiano(song, 'P')).toBe(pianoIn(song));
    expect(findPiano(song, 'Q')).toBe(pianoIn(song, 'Q'));
    for (const id of [null, 'nope', 'l1', 's2', 'T', 'P-m1', 'a', 'T-m1']) expect(findPiano(song, id)).toBeUndefined();
  });

  test('notesAt gives the notes of both hands that start exactly there', () => {
    const piano = pianoIn(song);
    const at = (barId: string, tick: number) => notesAt(piano, { barId, tick }).map((n) => n.id).sort();
    expect(at('P-m1', 0)).toEqual(['a', 'b', 'd']);
    expect(at('P-m1', 480)).toEqual(['c']); // 'a' still sounds, but doesn't start here
    expect(at('P-m1', 120)).toEqual([]);
    expect(at('P-m1', 960)).toEqual([]);
    expect(at('P-m2', 0)).toEqual(['e']);
    expect(at('P-m2', 480)).toEqual([]);
    expect(at('nope', 0)).toEqual([]);
    expect(at('Q-m1', 0)).toEqual([]);
  });
});

describe('a key: "A key of the piano adds a note at the chosen time, for the chosen hand"', () => {
  test.each(['R', 'L'] as const)('adds a note with the chosen length, hand %s', (hand) => {
    const next = tap(songWith(), 480, 61, { hand, length: 360, bar: 2, newId: ids() });
    expect(bars(next)).toEqual(['', `${hand}61:480+360`]);
    expect(pianoIn(next).measures[1]!.notes).toEqual([note('x1', 480, 61, 360, hand)]);
    valid(next);
  });

  test('several keys at one time make a chord, for both hands', () => {
    let song = tap(songWith(), 0, 60);
    song = tap(song, 0, 64, { length: 960 });
    song = tap(song, 0, 48, { hand: 'L', length: 1920 });
    expect(bars(song)).toEqual(['L48:0+1920 R60:0+480 R64:0+960', '']);
    valid(song);
  });

  test.each(['R', 'L'] as const)('"If the chosen hand already has that note there, the key removes it" (%s)', (hand) => {
    const song = songWith([[note('a', 480, 60, 960, hand), note('b', 480, 64, 480, hand), note('c', 960, 62, 480, hand)]]);
    const next = tap(song, 480, 60, { hand, length: 120 });
    expect(bars(next)).toEqual([`${hand}64:480+480 ${hand}62:960+480`]);
    valid(next);
  });

  test('the same key twice leaves no note', () => {
    const next = tap(tap(songWith(), 240, 70), 240, 70);
    expect(bars(next)).toEqual(['', '']);
  });

  test.each([
    ['R', 'L'],
    ['L', 'R'],
  ] as const)('"If only the other hand has it, the note changes hands and keeps its length" (%s to %s)', (from, to) => {
    const song = songWith([[note('a', 0, 60, 1440, from), note('b', 0, 64, 480, from)]]);
    const next = tap(song, 0, 60, { hand: to, length: 120 });
    expect(noteIn(next, 'a')).toEqual(note('a', 0, 60, 1440, to));
    expect(noteIn(next, 'b')).toEqual(note('b', 0, 64, 480, from));
    expect(pianoIn(next).measures[0]!.notes).toHaveLength(2);
    valid(next);
  });

  test.each(['R', 'L'] as const)('it shortens a note on its key that still sounds, of hand %s', (other) => {
    const song = songWith([[note('a', 0, 60, 960, other), note('other key', 0, 61, 960, other)]]);
    const next = tap(song, 480, 60, { length: 240 });
    expect(bars(next)).toEqual([`${other}60:0+480 ${other}61:0+960 R60:480+240`]);
    expect(noteIn(next, 'a')).toEqual(note('a', 0, 60, 480, other));
    valid(next);
  });

  test.each(['R', 'L'] as const)('a new note stops where the next note on its key begins, of hand %s', (other) => {
    const song = songWith([[note('a', 960, 60, 480, other), note('other key', 480, 62, 480, other)]]);
    const next = tap(song, 240, 60, { length: 1920 });
    expect(bars(next)).toEqual([`R60:240+720 ${other}62:480+480 ${other}60:960+480`]);
    valid(next);
  });

  test('both at once, and a note that ends at the new time stays', () => {
    const song = songWith([[note('a', 0, 60, 960), note('b', 960, 60, 480, 'L')]]);
    expect(bars(tap(song, 480, 60, { length: 1920 }))).toEqual(['R60:0+480 R60:480+480 L60:960+480']);
    expect(bars(tap(song, 1440, 60, { length: 1920 }))).toEqual(['R60:0+960 L60:960+480 R60:1440+480']);
    const gap = songWith([[note('a', 0, 60, 240), note('b', 960, 60, 480)]]);
    expect(bars(tap(gap, 240, 60, { length: 240 }))).toEqual(['R60:0+240 R60:240+240 R60:960+480']);
  });

  test('"Notes on different keys may overlap freely", also an octave apart', () => {
    const song = songWith([[note('a', 0, 60, 1920), note('b', 960, 62, 480, 'L')]]);
    const next = tap(tap(tap(song, 480, 61, { length: 1440 }), 240, 72, { length: 960 }), 0, 48, { hand: 'L', length: 1920 });
    expect(bars(next)).toEqual(['L48:0+1920 R60:0+1920 R72:240+960 R61:480+1440 L62:960+480']);
    valid(next);
  });

  test.each([
    ['4/4', fourFour, 1800, 480, 120],
    ['3/4', threeFour, 960, 1920, 480],
    ['6/8', sixEight, 1200, 960, 240],
    ['7/8', sevenEight, 1440, 480, 240],
  ])('%s: a new note is shortened where the bar ends', (_name, meter, tick, length, expected) => {
    const next = tap(songWith([[], []], meter), tick, 60, { length });
    expect(bars(next)).toEqual([`R60:${tick}+${expected}`, '']);
    valid(next);
  });

  test('a note on the same key in another bar is left alone', () => {
    const song = songWith([[note('a', 0, 60, 1920)], [note('b', 0, 60, 1920)]]);
    const next = tap(song, 1440, 60, { length: 1920 });
    expect(bars(next)).toEqual(['R60:0+1440 R60:1440+480', 'R60:0+1920']);
    expect(pianoIn(next).measures[1]).toEqual(pianoIn(song).measures[1]);
  });

  test('MIDI 0 and 127 and the last tick of a bar are fine', () => {
    let song = tap(songWith(), 0, 0);
    song = tap(song, 0, 127, { hand: 'L' });
    song = tap(song, 1919, 60);
    expect(bars(song)).toEqual(['R0:0+480 L127:0+480 R60:1919+1', '']);
    valid(song);
  });

  test.each([
    ['MIDI -1', place(0), -1],
    ['MIDI 128', place(0), 128],
    ['a tick before the bar', place(-120), 60],
    ['the tick -1', place(-1), 60],
    ['the end of the bar', place(1920), 60],
    ['a tick after the bar', place(2400), 60],
    ['an unknown bar', { barId: 'nope', tick: 0, hand: 'R' as Hand }, 60],
    ['a bar of another part', { barId: 'Q-m1', tick: 480, hand: 'R' as Hand }, 60],
    ['a bar of a tab', { barId: 'T-m1', tick: 480, hand: 'R' as Hand }, 60],
  ])('%s changes nothing', (_name, at, midi) => {
    const song = songWith();
    expect(tapKey(song, 'P', at, midi, 480, ids())).toBe(song);
  });

  test.each(meters)('%s: the end of the bar is outside it', (_name, meter) => {
    const song = songWith([[], []], meter);
    expect(tapKey(song, 'P', place(ticksPerMeasure(meter)), 60, 480, ids())).toBe(song);
  });

  test.each(['nope', 'T', 'l1', 's2', 'P-m1'])('the part "%s" changes nothing', (pianoId) => {
    const song = songWith();
    for (const barId of ['P-m1', 'T-m1'])
      expect(tapKey(song, pianoId, { barId, tick: 480, hand: 'R' }, 60, 480, ids())).toBe(song);
  });
});

describe('"Longer" and "Shorter"', () => {
  const press = (song: SongDoc, step: Step, direction: -1 | 1, noteIds: readonly string[] = ['a']) =>
    freeze(stepNotes(song, 'P', freeze([...noteIds]), step, direction));

  test.each([
    [360, 4, 1, 480],
    [360, 8, 1, 480],
    [360, 16, 1, 480],
    [480, 4, 1, 960],
    [480, 8, 1, 720],
    [480, 16, 1, 600],
    [120, 4, 1, 480],
    [360, 8, -1, 240],
    [360, 16, -1, 240],
    [960, 4, -1, 480],
    [600, 4, -1, 480],
    [1920, 16, -1, 1800],
  ] as const)('a length of %i with step 1/%i, direction %i, becomes %i', (length, step, direction, expected) => {
    const song = songWith([[note('a', 0, 60, length), note('other', 0, 61, length)]]);
    const next = press(song, step, direction);
    expect(noteIn(next, 'a')).toEqual(note('a', 0, 60, expected));
    expect(noteIn(next, 'other')).toEqual(note('other', 0, 61, length));
    valid(next);
  });

  test.each([
    [480, 4],
    [240, 4],
    [240, 8],
    [120, 8],
    [120, 16],
  ] as const)('a length of %i can\'t get shorter with step 1/%i: "isn\'t longer than one step"', (length, step) => {
    const song = songWith([[note('a', 0, 60, length)]]);
    expect(press(song, step, -1)).toBe(song);
  });

  test.each(['R', 'L'] as const)('a longer note stops at the next note on its key, of hand %s', (other) => {
    const song = songWith([[note('a', 0, 60, 240), note('b', 600, 60, 120, other), note('c', 240, 61, 120)]]);
    const once = press(song, 4, 1);
    expect(noteIn(once, 'a')!.durationTicks).toBe(480);
    const twice = press(once, 4, 1);
    expect(noteIn(twice, 'a')!.durationTicks).toBe(600);
    expect(noteIn(twice, 'b')).toEqual(note('b', 600, 60, 120, other));
    for (const step of steps) expect(press(twice, step, 1)).toBe(twice);
    valid(twice);
  });

  test('notes on other keys don\'t stop it', () => {
    const song = songWith([[note('a', 0, 60, 240), note('b', 240, 61, 240), note('c', 480, 72, 240, 'L')]]);
    expect(noteIn(press(song, 4, 1), 'a')!.durationTicks).toBe(480);
  });

  test.each([
    ['4/4', fourFour, 1440, 480],
    ['3/4', threeFour, 960, 480],
    ['6/8', sixEight, 960, 480],
    ['7/8', sevenEight, 1440, 240],
  ])('%s: a longer note stops at the end of the bar', (_name, meter, tick, room) => {
    const song = songWith([[note('a', tick, 60, 120)], []], meter);
    const next = press(song, 4, 1);
    expect(bars(next)).toEqual([`R60:${tick}+${room}`, '']);
    expect(press(next, 4, 1)).toBe(next);
    valid(next);
  });

  /** A chord: 'a' has room up to 360, 'c' is free, 'd' fills the bar, 'e' is short. */
  const chord = () =>
    songWith([
      [note('a', 0, 60, 240), note('b', 360, 60, 120), note('c', 0, 64, 240), note('d', 0, 48, 1920, 'L'), note('e', 0, 67, 120)],
    ]);

  test.each([
    [4, 1, [360, 480, 1920, 480]],
    [8, 1, [360, 480, 1920, 240]],
    [16, 1, [360, 360, 1920, 240]],
    [4, -1, [240, 240, 1440, 120]],
    [8, -1, [240, 240, 1680, 120]],
    [16, -1, [120, 120, 1800, 120]],
  ] as const)('several notes, step 1/%i, direction %i: "each as far as it has room"', (step, direction, lengths) => {
    const next = press(chord(), step, direction, ['a', 'c', 'd', 'e']);
    expect(['a', 'c', 'd', 'e'].map((id) => noteIn(next, id)!.durationTicks)).toEqual(lengths);
    expect(noteIn(next, 'b')).toEqual(note('b', 360, 60, 120));
    valid(next);
  });

  test('two chosen notes on one key', () => {
    const song = songWith([[note('a', 0, 60, 240), note('b', 480, 60, 240)]]);
    const once = press(song, 4, 1, ['a', 'b']);
    expect(bars(once)).toEqual(['R60:0+480 R60:480+480']);
    expect(bars(press(once, 4, 1, ['a', 'b']))).toEqual(['R60:0+480 R60:480+960']);
    expect(bars(press(once, 4, 1, ['b', 'a']))).toEqual(['R60:0+480 R60:480+960']);
  });

  test('unknown notes, other parts and no notes at all change nothing', () => {
    const song = songWith([[note('a', 0, 60, 960)]]);
    for (const step of steps)
      for (const direction of [-1, 1] as const) {
        for (const noteIds of [[], ['nope'], ['q1'], ['T-n1'], ['P-m1']]) expect(press(song, step, direction, noteIds)).toBe(song);
        for (const id of ['nope', 'T', 'l1', 'Q', 's2']) expect(stepNotes(song, id, ['a'], step, direction)).toBe(song);
        expect(stepNotes(song, 'T', ['T-n1'], step, direction)).toBe(song);
      }
    expect(noteIn(press(song, 4, -1, ['nope', 'a']), 'a')!.durationTicks).toBe(480);
  });
});

describe('"Delete"', () => {
  const song = () =>
    songWith([[note('a', 0, 60, 960), note('b', 0, 48, 480, 'L'), note('c', 0, 64), note('d', 960, 60)], [note('e', 0, 60)]]);

  test('deletes the chosen note and leaves the others as they are', () => {
    const next = deleteNotes(song(), 'P', freeze(['a']));
    expect(bars(next)).toEqual(['L48:0+480 R64:0+480 R60:960+480', 'R60:0+480']);
    valid(next);
  });

  test('deletes all chosen notes, of both hands', () => {
    const next = deleteNotes(song(), 'P', freeze(['a', 'b', 'c']));
    expect(bars(next)).toEqual(['R60:960+480', 'R60:0+480']);
    valid(next);
  });

  test('deletes notes of several bars', () => {
    expect(bars(deleteNotes(song(), 'P', ['d', 'e']))).toEqual(['L48:0+480 R60:0+960 R64:0+480', '']);
  });

  test('unknown notes, other parts and no notes at all change nothing', () => {
    const before = song();
    for (const noteIds of [[], ['nope'], ['q1'], ['T-n1'], ['P-m1']]) expect(deleteNotes(before, 'P', noteIds)).toBe(before);
    for (const id of ['nope', 'T', 'l1', 'Q', 's2']) expect(deleteNotes(before, id, ['a'])).toBe(before);
    expect(deleteNotes(before, 'T', ['T-n1'])).toBe(before);
  });
});

const bare = (time: { barId: string; tick: number } | null) => time && { barId: time.barId, tick: time.tick };
const at = (bar: number, tick: number) => ({ barId: `P-m${bar}`, tick });

describe('"Next goes on by the length that is shown"', () => {
  test.each(meterSteps)('%s, one step of 1/%i after another: every step of every bar, then the end', (_name, step, meter) => {
    const piano = pianoIn(songWith([[], [], []], meter));
    const seen: { barId: string; tick: number }[] = [at(1, 0)];
    for (let time = bare(nextTime(piano, at(1, 0), stepTicks(step))); time && seen.length < 100; ) {
      seen.push(time);
      time = bare(nextTime(piano, time, stepTicks(step)));
    }
    const starts = stepStarts(ticksPerMeasure(meter), step);
    expect(seen).toEqual([1, 2, 3].flatMap((bar) => starts.map((tick) => at(bar, tick))));
  });

  test.each(meters)('%s: "From the end of a bar it goes to the start of the next one"', (_name, meter) => {
    const piano = pianoIn(songWith([[], []], meter));
    const end = ticksPerMeasure(meter);
    for (const length of [120, 240, 360, 480, 960]) {
      expect(bare(nextTime(piano, at(1, end - length), length))).toEqual(at(2, 0));
      expect(nextTime(piano, at(2, end - length), length)).toBeNull();
      expect(bare(nextTime(piano, at(1, end - length - 120), length))).toEqual(at(1, end - 120));
    }
  });

  test.each(meters)('%s: a length longer than what is left goes to the next bar too', (_name, meter) => {
    const piano = pianoIn(songWith([[], []], meter));
    const end = ticksPerMeasure(meter);
    expect(bare(nextTime(piano, at(1, end - 120), 480))).toEqual(at(2, 0));
    expect(bare(nextTime(piano, at(1, 0), 3840))).toEqual(at(2, 0));
    expect(nextTime(piano, at(2, end - 120), 480)).toBeNull();
  });

  test('from a time between two steps, by exactly the length', () => {
    const piano = pianoIn(songWith([[], []], sevenEight));
    expect(bare(nextTime(piano, at(1, 120), 480))).toEqual(at(1, 600));
    expect(bare(nextTime(piano, at(1, 600), 360))).toEqual(at(1, 960));
  });

  test('"to the end of the shortest chosen note": only the given length counts, not other notes', () => {
    const piano = pianoIn(songWith([[note('left', 0, 48, 120, 'L'), note('a', 0, 60, 960), note('b', 240, 64, 120)], []]));
    expect(bare(nextTime(piano, at(1, 0), 960))).toEqual(at(1, 960));
  });
});

/** "The nearest earlier place where a note of that hand or a step starts, also in the bar before." */
function expectedBefore(piano: PianoBlock, from: { barId: string; tick: number; hand: Hand }, step: Step) {
  const length = ticksPerMeasure(piano.timeSignature);
  const here = piano.measures.findIndex((m) => m.id === from.barId) * length + from.tick;
  const [nearest] = piano.measures
    .flatMap((m, i) =>
      [...stepStarts(length, step), ...m.notes.filter((n) => n.hand === from.hand).map((n) => n.tick)].map((tick) => ({
        barId: m.id,
        tick,
        total: i * length + tick,
      })),
    )
    .filter((p) => p.total < here)
    .sort((a, b) => b.total - a.total);
  return bare(nearest ?? null);
}

describe('"Back goes to the nearest earlier place where a note of that hand or a step starts"', () => {
  const back = (piano: PianoBlock, bar: number, tick: number, step: Step, hand: Hand = 'R') =>
    bare(timeBefore(piano, place(tick, hand, bar), step));

  test.each(meterSteps)('%s, step 1/%i: through every step of every bar, back to the start', (_name, step, meter) => {
    const piano = pianoIn(songWith([[], [], []], meter));
    const starts = stepStarts(ticksPerMeasure(meter), step);
    const expected = [1, 2, 3].flatMap((bar) => starts.map((tick) => at(bar, tick))).reverse();
    const seen = [expected[0]!];
    while (seen.length < 100) {
      const last = seen[seen.length - 1]!;
      const time = bare(timeBefore(piano, { ...last, hand: 'R' }, step));
      if (!time) break;
      seen.push(time);
    }
    expect(seen).toEqual(expected);
  });

  test.each(meterSteps)('%s, step 1/%i: nothing before the start of the first bar', (_name, step, meter) => {
    const piano = pianoIn(songWith([[note('a', 0, 60), note('b', 0, 48, 480, 'L')], []], meter));
    expect(timeBefore(piano, place(0, 'R'), step)).toBeNull();
    expect(timeBefore(piano, place(0, 'L'), step)).toBeNull();
  });

  test.each([
    ['4/4', 4, fourFour, 1440],
    ['4/4', 8, fourFour, 1680],
    ['4/4', 16, fourFour, 1800],
    ['3/4', 4, threeFour, 960],
    ['3/4', 8, threeFour, 1200],
    ['3/4', 16, threeFour, 1320],
    ['6/8', 4, sixEight, 960],
    ['6/8', 8, sixEight, 1200],
    ['6/8', 16, sixEight, 1320],
    ['7/8', 4, sevenEight, 1440], // the last step is shorter
    ['7/8', 8, sevenEight, 1440],
    ['7/8', 16, sevenEight, 1560],
  ] as const)('%s, step 1/%i: from the start of a bar to the last step of the bar before, %j', (_name, step, meter, tick) => {
    expect(back(pianoIn(songWith([[], []], meter)), 2, 0, step)).toEqual(at(1, tick));
  });

  test('a note of that hand between two steps is found, and one of the other hand isn\'t', () => {
    const piano = pianoIn(songWith([[note('r', 120, 60, 120), note('l', 360, 48, 120, 'L')], []]));
    expect(back(piano, 1, 480, 4, 'R')).toEqual(at(1, 120));
    expect(back(piano, 1, 480, 4, 'L')).toEqual(at(1, 360));
    expect(back(piano, 1, 120, 4, 'R')).toEqual(at(1, 0));
    expect(back(piano, 1, 360, 4, 'L')).toEqual(at(1, 0));
    expect(back(piano, 1, 360, 4, 'R')).toEqual(at(1, 120));
    expect(back(piano, 1, 960, 4, 'R')).toEqual(at(1, 480)); // the step is nearer than the note
    expect(back(piano, 1, 500, 4, 'R')).toEqual(at(1, 480));
  });

  test.each(meters)('%s: a note after the last step of the bar before', (_name, meter) => {
    const end = ticksPerMeasure(meter);
    const piano = pianoIn(songWith([[note('a', end - 120, 60, 120)], []], meter));
    expect(back(piano, 2, 0, 4, 'R')).toEqual(at(1, end - 120));
    expect(back(piano, 2, 0, 4, 'L')).toEqual(at(1, stepStarts(end, 4).at(-1)!));
  });

  test('the tail of a longer note is no place', () => {
    const piano = pianoIn(songWith([[note('a', 0, 60, 1920)], []]));
    expect(back(piano, 1, 960, 4)).toEqual(at(1, 480));
    expect(back(piano, 2, 0, 4)).toEqual(at(1, 1440));
  });

  test('an empty bar between: the nearest place, not the nearest note', () => {
    const piano = pianoIn(songWith([[note('a', 1800, 60, 120)], [], []]));
    expect(back(piano, 3, 0, 4)).toEqual(at(2, 1440));
    expect(back(piano, 2, 0, 4)).toEqual(at(1, 1800));
  });

  test.each(meterSteps)('%s, step 1/%i: from every 1/32 of a part with notes off the steps', (_name, step, meter) => {
    const end = ticksPerMeasure(meter);
    const piano = pianoIn(
      songWith(
        [
          [note('a', 60, 60, 60), note('b', 420, 48, 60, 'L'), note('c', 780, 62, 60), note('d', end - 60, 64, 60)],
          [note('e', 300, 48, 60, 'L'), note('f', end - 180, 50, 60, 'L')],
          [],
          [note('g', 0, 60, 60), note('h', 540, 62, 60)],
        ],
        meter,
      ),
    );
    for (let bar = 1; bar <= 4; bar++)
      for (let tick = 0; tick < end; tick += 60)
        for (const hand of ['R', 'L'] as const)
          expect([bar, tick, hand, back(piano, bar, tick, step, hand)]).toEqual([
            bar,
            tick,
            hand,
            expectedBefore(piano, place(tick, hand, bar), step),
          ]);
  });
});

describe('bars of a piano part', () => {
  const song = () => songWith([[note('a', 0, 60), note('l', 240, 48, 960, 'L')], [note('b', 0, 62)]]);
  const barIds = (s: SongDoc) => pianoIn(s).measures.map((m) => m.id);

  test.each([
    ['after the first', 'P-m1', ['P-m1', 'x1', 'P-m2']],
    ['after the last', 'P-m2', ['P-m1', 'P-m2', 'x1']],
    ['at the end', null, ['P-m1', 'P-m2', 'x1']],
  ])('an empty bar is added %s', (_name, after, expected) => {
    const before = song();
    const next = addBar(before, 'P', after, ids());
    expect(barIds(next)).toEqual(expected);
    expect(pianoIn(next).measures.find((m) => m.id === 'x1')!.notes).toEqual([]);
    for (const measure of pianoIn(before).measures) expect(pianoIn(next).measures).toContainEqual(measure);
    valid(next);
  });

  test('"A copied bar goes directly after the original, with new IDs"', () => {
    const before = song();
    const next = copyBar(before, 'P', 'P-m1', ids());
    expect(pianoIn(next).measures).toHaveLength(3);
    expect(barIds(next)[0]).toBe('P-m1');
    expect(barIds(next)[2]).toBe('P-m2');
    expect(bars(next)).toEqual(['R60:0+480 L48:240+960', 'R60:0+480 L48:240+960', 'R62:0+480']);
    expect(pianoIn(next).measures[0]).toEqual(pianoIn(before).measures[0]);
    valid(next); // every ID is unique
  });

  test('clearing a bar deletes its notes', () => {
    const next = freeze(clearBar(song(), 'P', 'P-m1'));
    expect(bars(next)).toEqual(['', 'R62:0+480']);
    expect(barIds(next)).toEqual(['P-m1', 'P-m2']);
    expect(clearBar(next, 'P', 'P-m1')).toBe(next);
    valid(next);
  });

  test('a bar can be deleted, but not the last one that is left, which can be cleared', () => {
    const next = freeze(deleteBar(song(), 'P', 'P-m1'));
    expect(barIds(next)).toEqual(['P-m2']);
    valid(next);
    expect(deleteBar(next, 'P', 'P-m2')).toBe(next);
    expect(bars(clearBar(next, 'P', 'P-m2'))).toEqual(['']);
  });

  const unknown: [string, (s: SongDoc) => SongDoc][] = [
    ...['nope', 'l1', 's2', 'P-m1'].flatMap((block): [string, (s: SongDoc) => SongDoc][] => [
      [`addBar on ${block}`, (s) => addBar(s, block, null, ids())],
      [`copyBar on ${block}`, (s) => copyBar(s, block, 'P-m1', ids())],
      [`clearBar on ${block}`, (s) => clearBar(s, block, 'P-m1')],
      [`deleteBar on ${block}`, (s) => deleteBar(s, block, 'P-m1')],
    ]),
    ['addBar after an unknown bar', (s) => addBar(s, 'P', 'nope', ids())],
    ['addBar after a bar of another part', (s) => addBar(s, 'P', 'Q-m1', ids())],
    ['addBar after a bar of a tab', (s) => addBar(s, 'P', 'T-m1', ids())],
    ['copyBar of an unknown bar', (s) => copyBar(s, 'P', 'nope', ids())],
    ['copyBar of a bar of another part', (s) => copyBar(s, 'P', 'Q-m1', ids())],
    ['clearBar of an unknown bar', (s) => clearBar(s, 'P', 'nope')],
    ['clearBar of a bar of another part', (s) => clearBar(s, 'P', 'Q-m1')],
    ['deleteBar of an unknown bar', (s) => deleteBar(s, 'P', 'nope')],
    ['deleteBar of a bar of a tab', (s) => deleteBar(s, 'P', 'T-m1')],
  ];

  test.each(unknown)('%s changes nothing', (_name, edit) => {
    const before = song();
    expect(edit(before)).toBe(before);
  });
});

describe('edits and the rest of the song', () => {
  const song = () => songWith([[note('a', 0, 60, 480), note('b', 960, 62, 480, 'L')], []]);
  const edits: [string, (s: SongDoc) => SongDoc][] = [
    ['tapKey that adds', (s) => tapKey(s, 'P', place(480), 64, 480, fresh)],
    ['tapKey that changes hands', (s) => tapKey(s, 'P', place(0, 'L'), 60, 480, fresh)],
    ['tapKey that removes', (s) => tapKey(s, 'P', place(960, 'L'), 62, 480, fresh)],
    ['stepNotes', (s) => stepNotes(s, 'P', ['a'], 8, -1)],
    ['deleteNotes', (s) => deleteNotes(s, 'P', ['a'])],
    ['addBar', (s) => addBar(s, 'P', null, fresh)],
    ['copyBar', (s) => copyBar(s, 'P', 'P-m1', fresh)],
    ['clearBar', (s) => clearBar(s, 'P', 'P-m1')],
    ['deleteBar', (s) => deleteBar(s, 'P', 'P-m1')],
  ];

  test.each(edits)('%s: a new song, and other blocks and sections keep their identity', (_name, edit) => {
    const before = song();
    const copy = structuredClone(before);
    const next = edit(before);
    expect(next).not.toBe(before);
    expect(before).toEqual(copy);
    expect(next.sections[0]).toBe(before.sections[0]);
    expect(next.sections[2]).toBe(before.sections[2]);
    expect(next.sections[1]!.blocks).toHaveLength(4);
    for (const i of [1, 2, 3]) expect(next.sections[1]!.blocks[i]).toBe(before.sections[1]!.blocks[i]);
    valid(next);
  });

  test('undo: every change is one step, and an edit that changes nothing is none', () => {
    const states = [song()];
    let history = startHistory(states[0]!);
    for (const [, edit] of edits) {
      const next = freeze(edit(history.present));
      if (next === history.present) continue; // earlier edits may have left it nothing to change
      states.push(next);
      history = change(history, next);
    }
    expect(states.length).toBeGreaterThan(6);
    const nothing: ((s: SongDoc) => SongDoc)[] = [
      (s) => tapKey(s, 'P', place(0), 128, 480, fresh),
      (s) => stepNotes(s, 'P', ['nope'], 8, 1),
      (s) => deleteNotes(s, 'P', []),
      (s) => addBar(s, 'nope', null, fresh),
      (s) => clearBar(s, 'P', 'nope'),
    ];
    for (const edit of nothing) expect(change(history, edit(history.present))).toBe(history);
    for (let i = states.length - 2; i >= 0; i--) {
      history = undo(history);
      expect(history.present).toBe(states[i]);
    }
    expect(undo(history)).toBe(history);
    // An edit that changes nothing keeps what can be redone.
    expect(change(history, deleteNotes(history.present, 'P', ['nope'])).future).toHaveLength(states.length - 1);
    for (let i = 1; i < states.length; i++) {
      history = redo(history);
      expect(history.present).toBe(states[i]);
    }
  });
});

// Thousands of random edits, each compared with the same edit worked out from the rules.

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = () => number;
const pick = <T>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
type Bars = PianoBlock['measures'];

const pianos = (song: SongDoc) => song.sections.flatMap((s) => s.blocks).flatMap((b) => (b.type === 'piano' ? [b] : []));

/** The bars as text. An ID that isn't known yet, so a new one, reads as "*". */
const asText = (measures: Bars, known: Set<string>) =>
  measures.map((m) => {
    const name = (id: string) => (known.has(id) ? id : '*');
    const notes = m.notes.map((n) => `${name(n.id)}=${n.hand}${n.midi}:${n.tick}+${n.durationTicks}`).sort();
    return `${name(m.id)} [${notes.join(' ')}]`;
  });

/** Broken limits: a key that sounds twice at once, a note outside its bar, a repeated ID. */
function broken(song: SongDoc): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const claim = (id: string) => {
    if (seen.has(id)) found.push(`the ID ${id} is used twice`);
    seen.add(id);
  };
  for (const section of song.sections) {
    claim(section.id);
    for (const block of section.blocks) {
      claim(block.id);
      if (block.type === 'lyric' || block.type === 'chart') continue;
      const length = ticksPerMeasure(block.timeSignature);
      for (const m of block.measures) {
        claim(m.id);
        for (const n of m.notes) claim(n.id);
        if (block.type !== 'piano') continue;
        const notes = m.notes as Note[];
        for (const a of notes) {
          if (a.tick < 0 || a.durationTicks < 1 || a.tick + a.durationTicks > length) found.push(`${a.id} leaves its bar`);
          for (const b of notes)
            if (a !== b && a.midi === b.midi && a.tick <= b.tick && a.tick + a.durationTicks > b.tick)
              found.push(`${a.id} and ${b.id} sound twice at once`);
        }
      }
    }
  }
  return found;
}

const operations = [
  ...Array<string>(22).fill('tap'),
  ...Array<string>(8).fill('step'),
  ...Array<string>(4).fill('delete'),
  'addBar', 'addBar', 'copyBar', 'copyBar', 'clearBar', 'deleteBar', 'deleteBar', 'deleteBar', 'addPiano',
];

/** One random edit: what to call, on which part, and what its bars must look like afterwards. */
function randomEdit(song: SongDoc, random: Random, newId: () => string) {
  const parts = pianos(song);
  const piano = pick(random, parts);
  const length = ticksPerMeasure(piano.timeSignature);
  const index = Math.floor(random() * piano.measures.length);
  const bar = piano.measures[index]!;
  const expected = structuredClone(piano.measures);
  const target = expected[index]!;
  const known = new Set(piano.measures.flatMap((m) => [m.id, ...m.notes.map((n) => n.id)]));

  let operation = pick(random, operations);
  if ((operation === 'addBar' || operation === 'copyBar') && piano.measures.length >= 5) operation = 'deleteBar';
  if (operation === 'addPiano' && parts.length >= 4) operation = 'tap';

  let apply: (s: SongDoc) => SongDoc;
  let call: string;

  if (operation === 'tap') {
    // Often a note that is there, so that removing and changing hands happen.
    const there = bar.notes.length && random() < 0.3 ? pick(random, bar.notes) : undefined;
    const midi = there?.midi ?? (random() < 0.02 ? pick(random, [-1, 128]) : pick(random, [48, 60, 60, 61, 62, 64, 67, 72]));
    const tick =
      there?.tick ??
      (random() < 0.02
        ? pick(random, [-120, length, length + 120])
        : random() < 0.1
          ? Math.floor(random() * length)
          : 120 * Math.floor((random() * length) / 120));
    const hand = pick(random, ['L', 'R'] as const);
    const duration = pick(random, [120, 240, 360, 480, 960, 1920, 3840]);
    call = `tapKey ${bar.id} ${tick} ${hand}${midi} length ${duration}`;
    apply = (s) => tapKey(s, piano.id, { barId: bar.id, tick, hand }, midi, duration, newId);
    if (midi >= 0 && midi <= 127 && tick >= 0 && tick < length) {
      const own = target.notes.find((n) => n.tick === tick && n.midi === midi);
      if (own && own.hand === hand) target.notes = target.notes.filter((n) => n !== own);
      else if (own) own.hand = hand;
      else {
        const onKey = target.notes.filter((n) => n.midi === midi);
        const end = Math.min(tick + duration, length, ...onKey.filter((n) => n.tick > tick).map((n) => n.tick));
        for (const n of onKey)
          if (n.tick < tick && n.tick + n.durationTicks > tick) n.durationTicks = tick - n.tick;
        target.notes.push(note('new', tick, midi, end - tick, hand));
      }
    }
  } else if (operation === 'step' || operation === 'delete') {
    const all = bar.notes.map((n) => n.id);
    const noteIds = all.filter(() => random() < 0.5);
    if (random() < 0.05) noteIds.push('nope');
    if (operation === 'delete') {
      call = `deleteNotes ${noteIds.join()}`;
      apply = (s) => deleteNotes(s, piano.id, noteIds);
      target.notes = target.notes.filter((n) => !noteIds.includes(n.id));
    } else {
      const step = pick(random, steps);
      const direction = random() < 0.65 ? 1 : -1;
      call = `stepNotes ${noteIds.join()} 1/${step} ${direction}`;
      apply = (s) => stepNotes(s, piano.id, noteIds, step, direction);
      const size = stepTicks(step);
      for (const n of target.notes.filter((x) => noteIds.includes(x.id))) {
        if (direction > 0) {
          const next = target.notes.filter((x) => x.midi === n.midi && x.tick > n.tick).map((x) => x.tick);
          const room = Math.min(length, ...next) - n.tick;
          n.durationTicks = Math.min(room, (Math.floor(n.durationTicks / size) + 1) * size);
        } else if (n.durationTicks > size) {
          n.durationTicks = (Math.ceil(n.durationTicks / size) - 1) * size;
        }
      }
    }
  } else if (operation === 'addBar') {
    const after = random() < 0.2 ? null : bar.id;
    call = `addBar after ${after}`;
    apply = (s) => addBar(s, piano.id, after, newId);
    expected.splice(after === null ? expected.length : index + 1, 0, { id: 'new', notes: [] });
  } else if (operation === 'copyBar') {
    call = `copyBar ${bar.id}`;
    apply = (s) => copyBar(s, piano.id, bar.id, newId);
    expected.splice(index + 1, 0, { id: 'new', notes: target.notes.map((n) => ({ ...n, id: 'new' })) });
  } else if (operation === 'clearBar') {
    call = `clearBar ${bar.id}`;
    apply = (s) => clearBar(s, piano.id, bar.id);
    target.notes = [];
  } else if (operation === 'deleteBar') {
    call = `deleteBar ${bar.id}`;
    apply = (s) => deleteBar(s, piano.id, bar.id);
    if (expected.length > 1) expected.splice(index, 1);
  } else {
    const chosen = pick(random, [null, 'l1', 'T', 's1', 's3', piano.id]);
    call = `addPiano at ${chosen}`;
    apply = (s) => addPiano(s, chosen, newId);
  }
  return { call: `${call} on ${piano.id}`, operation, apply, pianoId: piano.id, known, expected };
}

describe('thousands of random edits', () => {
  test.each([
    ['4/4', fourFour, 1],
    ['3/4', threeFour, 2],
    ['6/8', sixEight, 3],
    ['7/8', sevenEight, 4],
  ])('%s: every edit does what the rules say, and the song stays valid', (_name, meter, seed) => {
    const random = seeded(seed);
    const newId = ids('r');
    let song = songWith([[], []], meter);
    const tab = song.sections[1]!.blocks[3];
    for (let i = 0; i < 1000; i++) {
      const edit = randomEdit(song, random, newId);
      const next = freeze(edit.apply(song)); // the input is frozen, so changing it would throw
      const step = `edit ${i}: ${edit.call}`;
      if (edit.operation === 'addPiano') {
        expect([step, pianos(next).length]).toEqual([step, pianos(song).length + 1]);
      } else {
        const before = asText(pianoIn(song, edit.pianoId).measures, edit.known);
        const wanted = asText(edit.expected, edit.known);
        expect([step, asText(pianoIn(next, edit.pianoId).measures, edit.known)]).toEqual([step, wanted]);
        expect([step, next === song]).toEqual([step, before.join() === wanted.join()]);
      }
      expect([step, broken(next)]).toEqual([step, []]);
      expect(next.sections.flatMap((s) => s.blocks)).toContain(tab);
      song = next;
      if (i % 250 === 249) valid(song);
    }
    valid(song);
  });
});
