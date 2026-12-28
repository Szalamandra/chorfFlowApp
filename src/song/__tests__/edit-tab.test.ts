// Written from the "Guitar tabs", "Undo", "Timing", "Limits" and "Practice" rules in PLAN.md, not from the code.
import { durationName, stepDuration, stepStarts, stepTicks, tappedTick } from '@/music/steps';
import { tabMarks } from '@/music/tab-marks';
import { barSeconds, estimateLength } from '@/practice/length';
import {
  addTab, canLink, deleteNote, findNote, findTab, newTab, noteAt, putNote,
  setTuning, stepNote, toggleLink,
} from '@/song/edit-tab';
import { addBar, clearBar, copyBar, deleteBar } from '@/song/edit-bars';
import { change, redo, startHistory, undo } from '@/song/history';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import { songSchema, ticksPerMeasure, type SongDoc, type TabBlock, type TimeSignature } from '@/song/schema';

type Note = TabBlock['measures'][number]['notes'][number];
type Link = 'slur' | 'slide';
type Step = 4 | 8 | 16;

const standard = [64, 59, 55, 50, 45, 40];
const dropD = [64, 59, 55, 50, 45, 38];
const fourFour: TimeSignature = { beats: 4, unit: 4 };
const threeFour: TimeSignature = { beats: 3, unit: 4 };
const sixEight: TimeSignature = { beats: 6, unit: 8 };
const sevenEight: TimeSignature = { beats: 7, unit: 8 };
const meters: [string, TimeSignature][] = [['4/4', fourFour], ['3/4', threeFour], ['6/8', sixEight], ['7/8', sevenEight]];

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

const note = (id: string, tick: number, string: number, fret: number, durationTicks = 240, link?: Link): Note => ({
  id,
  tick,
  durationTicks,
  string,
  fret,
  ...(link ? { link } : {}),
});

const tabBlock = (id: string, bars: Note[][], timeSignature = fourFour, tuning = standard): TabBlock => ({
  type: 'tab',
  id,
  timeSignature: { ...timeSignature },
  tuning: [...tuning],
  measures: bars.map((notes, i) => ({ id: `${id}-m${i + 1}`, notes })),
});

/** Sections s1 (lines l1, l2), s2 (tab T, line l3, tab U, piano P) and s3 (empty). Frozen all the way down. */
function songWith(bars: Note[][] = [[], []], meter = fourFour, tuning = standard): SongDoc {
  return freeze({
    ...structuredClone(lyricsSample),
    meta: { ...structuredClone(lyricsSample.meta), timeSignature: { ...meter } },
    sections: [
      { id: 's1', label: 'Verse', blocks: [lineFromMarkup('l1', '[Am]One'), lineFromMarkup('l2', 'two')] },
      {
        id: 's2',
        label: '',
        blocks: [
          tabBlock('T', bars, meter, tuning),
          lineFromMarkup('l3', 'three'),
          tabBlock('U', [[note('u1', 0, 1, 3)]], meter),
          {
            type: 'piano' as const,
            id: 'P',
            timeSignature: { ...meter },
            measures: [{ id: 'P-m1', notes: [{ id: 'P-n1', tick: 0, durationTicks: 240, midi: 60, hand: 'R' as const }] }],
          },
        ],
      },
      { id: 's3', label: 'Empty', blocks: [] },
    ],
  });
}

const tabIn = (song: SongDoc, id = 'T') => {
  const found = song.sections.flatMap((s) => s.blocks).find((b) => b.id === id);
  if (found?.type !== 'tab') throw new Error(`no tab ${id}`);
  return found;
};

/** Each bar as "string:tick+length:fret", with ":slur" or ":slide", in string and time order. */
const bars = (song: SongDoc, id = 'T') =>
  tabIn(song, id).measures.map((m) =>
    [...m.notes]
      .sort((a, b) => a.string - b.string || a.tick - b.tick)
      .map((n) => `${n.string}:${n.tick}+${n.durationTicks}:${n.fret}${n.link ? `:${n.link}` : ''}`)
      .join(' '),
  );

const place = (tick: number, string: number, bar = 1) => ({ barId: `T-m${bar}`, tick, string });
const fresh = ids('f');
const put = (song: SongDoc, tick: number, string: number, fret: number, length = 240, bar = 1, newId = fresh) =>
  freeze(putNote(song, 'T', place(tick, string, bar), fret, length, newId));
const shown = (song: SongDoc) => Object.fromEntries(tabMarks(tabIn(song)));
const valid = (song: SongDoc) => expect(songSchema.safeParse(song).error?.issues ?? []).toEqual([]);

test('the fixture of these tests is a valid song', () => valid(songWith()));

describe('steps: "1/4, 1/8 or 1/16 of a whole note"', () => {
  test('in ticks', () => {
    expect([stepTicks(4), stepTicks(8), stepTicks(16)]).toEqual([480, 240, 120]);
  });

  const every = (size: number, count: number) => Array.from({ length: count }, (_, i) => i * size);
  test.each([
    ['4/4', 1920, 4, 8, 16],
    ['3/4', 1440, 3, 6, 12],
    ['6/8', 1440, 3, 6, 12],
    ['7/8', 1680, 4, 7, 14], // "The last step of a bar is shorter when the bar doesn't divide evenly."
  ])('%s: where the steps of a bar start', (_name, length, quarters, eighths, sixteenths) => {
    expect(stepStarts(length, 4)).toEqual(every(480, quarters));
    expect(stepStarts(length, 8)).toEqual(every(240, eighths));
    expect(stepStarts(length, 16)).toEqual(every(120, sixteenths));
  });

  test.each([
    [240, 8, 1, 480],
    [120, 16, 1, 240],
    [120, 4, 1, 480],
    [360, 8, 1, 480],
    [480, 4, 1, 960],
    [600, 4, 1, 960],
    [480, 8, -1, 240],
    [360, 8, -1, 240],
    [360, 16, -1, 240],
    [600, 4, -1, 480],
    [960, 4, -1, 480],
    // "A note that isn't longer than one step can't get shorter."
    [480, 4, -1, 480],
    [240, 4, -1, 240],
    [240, 8, -1, 240],
    [120, 8, -1, 120],
    [120, 16, -1, 120],
  ] as const)('a length of %i with step 1/%i, direction %i, becomes %i', (ticks, step, direction, expected) => {
    expect(stepDuration(ticks, step, direction)).toBe(expected);
  });

  test.each([
    [120, '1/16'], [240, '1/8'], [360, '3/16'], [480, '1/4'], [600, '5/16'], [720, '3/8'], [960, '1/2'],
    [1440, '3/4'], [1680, '7/8'], [1920, '1'],
  ])('%i ticks are named %s', (ticks, name) => {
    expect(durationName(ticks)).toBe(name);
  });

  test.each([
    ['an empty place: the start of the step', [], 500, 4, 480],
    ['an empty place with a 1/8 step', [], 730, 8, 720],
    ['the end of a 1/16 step', [], 599, 16, 480],
    ['the start of a 1/16 step', [], 600, 16, 600],
    ['the shorter last step of a 7/8 bar', [], 1679, 4, 1440],
    ['under the tail of a longer note', [0], 500, 8, 480],
    ['on a note', [480], 500, 8, 480],
    ['on a note between two 1/8 steps', [120], 200, 8, 120],
    ['a note of the next step is not chosen', [480], 470, 8, 240],
    ['several notes in one step, the first is nearest', [360, 0, 240], 30, 4, 0],
    ['several notes in one step, the middle is nearest', [360, 0, 240], 260, 4, 240],
    ['several notes in one step, the last is nearest', [360, 0, 240], 470, 4, 360],
  ] as const)('a tap, %s', (_name, ticks, tick, step, expected) => {
    expect(tappedTick(ticks.map((t) => ({ tick: t })), tick, step)).toBe(expected);
  });
});

describe('the estimated length', () => {
  test.each([
    [fourFour, 4, 120, 8],
    [threeFour, 2, 90, 4],
    [sixEight, 1, 120, 1.5],
    [sevenEight, 2, 60, 7],
    [{ beats: 12, unit: 8 }, 1, 60, 6],
    [fourFour, 4, undefined, 8],
    [sevenEight, 3, undefined, 6],
    [fourFour, 0, 100, 0],
  ] as const)('the bars of a %j tab: %i bars at %s BPM take %d s', (timeSignature, count, bpm, seconds) => {
    const tab = tabBlock('T', Array.from({ length: count }, () => []), timeSignature);
    expect(barSeconds(tab, bpm)).toBeCloseTo(seconds, 6);
  });

  test.each([
    [0, undefined, 10],
    [1, undefined, 10],
    [2, undefined, 12],
    [10, undefined, 60],
    [10, 8.4, 68],
    [10, 8.6, 69],
    [0, 3, 10],
    [0, 25.2, 25],
    [600, undefined, 3600],
    [1000, undefined, 3600],
    [599, 10, 3600],
    [0, 100000, 3600],
  ])('%i lines and %s s of tabs: %i s, "at least 0:10 and at most 60:00"', (lines, tabs, expected) => {
    expect(estimateLength(lines, tabs)).toBe(expected);
  });
});

describe('a new tab', () => {
  test.each(meters)('%s: four empty bars, the time signature and the standard tuning', (_name, meter) => {
    const made: string[] = [];
    const next = ids();
    const tab = newTab(meter, () => {
      made.push(next());
      return made[made.length - 1]!;
    });
    expect(tab).toEqual({ type: 'tab', id: made[0], timeSignature: meter, tuning: standard, measures: tab.measures });
    expect(tab.measures.map((m) => m.notes)).toEqual([[], [], [], []]);
    expect(new Set([tab.id, ...tab.measures.map((m) => m.id)]).size).toBe(5);
  });

  const blockIds = (song: SongDoc) => song.sections.map((s) => s.blocks.map((b) => b.id));

  test.each([
    ['below the chosen line', 'l1', [['l1', 'x1', 'l2'], ['T', 'l3', 'U', 'P'], []]],
    ['below the last line of a section', 'l2', [['l1', 'l2', 'x1'], ['T', 'l3', 'U', 'P'], []]],
    ['below the chosen tab', 'T', [['l1', 'l2'], ['T', 'x1', 'l3', 'U', 'P'], []]],
    ['to the end of the chosen section', 's1', [['l1', 'l2', 'x1'], ['T', 'l3', 'U', 'P'], []]],
    ['into an empty chosen section', 's3', [['l1', 'l2'], ['T', 'l3', 'U', 'P'], ['x1']]],
    ['into a new section when nothing is chosen', null, [['l1', 'l2'], ['T', 'l3', 'U', 'P'], [], ['x1']]],
  ])('goes %s', (_name, chosen, expected) => {
    const song = songWith([[], []], sixEight);
    const next = addTab(song, chosen, ids());
    expect(blockIds(next)).toEqual(expected);
    const added = tabIn(next, 'x1');
    expect(added.timeSignature).toEqual(sixEight);
    expect(added.tuning).toEqual(standard);
    expect(added.measures.map((m) => m.notes)).toEqual([[], [], [], []]);
    valid(next);
    // Everything else stays the same object.
    song.sections.forEach((section, i) => {
      if (!next.sections[i]!.blocks.includes(added)) expect(next.sections[i]).toBe(section);
      for (const block of section.blocks) expect(next.sections[i]!.blocks).toContain(block);
    });
  });
});

describe('finding tabs and notes', () => {
  const song = songWith([[note('a', 0, 1, 5, 960)], [note('b', 480, 2, 7)]]);

  test('findTab', () => {
    expect(findTab(song, 'T')).toBe(tabIn(song));
    for (const id of [null, 'nope', 'l1', 's2', 'P', 'T-m1', 'a']) expect(findTab(song, id)).toBeUndefined();
  });

  test('findNote', () => {
    expect(findNote(song, 'T', 'b')).toEqual(note('b', 480, 2, 7));
    for (const [tab, id] of [['T', 'nope'], ['nope', 'a'], ['T', 'u1'], ['U', 'a'], ['l1', 'a']] as const)
      expect(findNote(song, tab, id)).toBeUndefined();
  });

  test('noteAt is the note that starts exactly there', () => {
    const tab = tabIn(song);
    expect(noteAt(tab, place(0, 1))?.id).toBe('a');
    expect(noteAt(tab, place(480, 2, 2))?.id).toBe('b');
    for (const at of [place(480, 1), place(0, 2), place(0, 1, 2), place(480, 2), { barId: 'nope', tick: 0, string: 1 }])
      expect(noteAt(tab, at)).toBeUndefined();
  });
});

describe('a fret number', () => {
  test('puts a note with the chosen length at an empty place', () => {
    const next = put(songWith(), 480, 3, 7, 360, 2, ids());
    expect(bars(next)).toEqual(['', '3:480+360:7']);
    expect(tabIn(next).measures[1]!.notes[0]!.id).toBe('x1');
    valid(next);
  });

  test.each([
    ['4/4', fourFour, 1800, 480, 120],
    ['3/4', threeFour, 960, 1920, 480],
    ['6/8', sixEight, 1200, 960, 240],
    ['7/8', sevenEight, 1440, 480, 240],
  ])('%s: a new note is shortened where the bar ends', (_name, meter, tick, length, expected) => {
    expect(bars(put(songWith([[], []], meter), tick, 1, 2, length))).toEqual([`1:${tick}+${expected}:2`, '']);
  });

  test('a new note is shortened where the next note on its string begins', () => {
    const song = songWith([[note('a', 480, 1, 5), note('other', 360, 2, 5)]]);
    expect(bars(put(song, 240, 1, 3, 960))).toEqual(['1:240+240:3 1:480+240:5 2:360+240:5']);
  });

  test('it shortens a note on its string that still sounds', () => {
    const song = songWith([[note('a', 0, 1, 5, 960), note('other', 0, 2, 5, 960)]]);
    expect(bars(put(song, 480, 1, 3))).toEqual(['1:0+480:5 1:480+240:3 2:0+960:5']);
  });

  test('both at once, and a note that ends at the new place stays', () => {
    const song = songWith([[note('a', 0, 1, 5, 960), note('b', 960, 1, 8)]]);
    expect(bars(put(song, 480, 1, 3, 1920))).toEqual(['1:0+480:5 1:480+480:3 1:960+240:8']);
    expect(bars(put(song, 1200, 1, 3, 120))).toEqual(['1:0+960:5 1:960+240:8 1:1200+120:3']);
  });

  test('on a note it changes the fret and keeps the ID, the length and the mark', () => {
    const song = songWith([[note('a', 0, 1, 5), note('b', 480, 1, 7, 720, 'slide')]]);
    const next = put(song, 480, 1, 9, 120);
    expect(findNote(next, 'T', 'b')).toEqual(note('b', 480, 1, 9, 720, 'slide'));
    expect(tabIn(next).measures[0]!.notes).toHaveLength(2);
    valid(next);
  });

  test('the same fret changes nothing', () => {
    const song = songWith([[note('a', 0, 1, 5)]]);
    expect(put(song, 0, 1, 5, 960)).toBe(song);
  });

  test.each([
    ['before the bar', place(-120, 1), 3],
    ['at the end of the bar', place(1920, 1), 3],
    ['above string 1', place(0, 0), 3],
    ['below string 6', place(0, 7), 3],
    ['a fret below 0', place(0, 1), -1],
    ['a fret above 24', place(0, 1), 25],
    ['an unknown bar', { barId: 'nope', tick: 0, string: 1 }, 3],
    ['a bar of another tab', { barId: 'U-m1', tick: 480, string: 1 }, 3],
  ])('%s changes nothing', (_name, at, fret) => {
    const song = songWith();
    expect(putNote(song, 'T', at, fret, 240, ids())).toBe(song);
  });

  test('frets 0 and 24 are fine, and the strings are those of the tuning', () => {
    expect(bars(put(put(songWith(), 0, 1, 0), 0, 6, 24))).toEqual(['1:0+240:0 6:0+240:24', '']);
    const bass = songWith([[]], fourFour, [43, 38, 33, 28]);
    expect(put(bass, 0, 5, 3)).toBe(bass);
    expect(bars(put(bass, 0, 4, 3))).toEqual(['4:0+240:3']);
  });

  test('deleting a note leaves the others as they are', () => {
    const song = songWith([[note('a', 0, 1, 5), note('b', 240, 1, 7), note('c', 0, 2, 1)], [note('d', 0, 1, 2)]]);
    const next = deleteNote(song, 'T', 'b');
    expect(bars(next)).toEqual(['1:0+240:5 2:0+240:1', '1:0+240:2']);
    valid(next);
    expect(deleteNote(song, 'T', 'nope')).toBe(song);
  });
});

describe('"Longer" and "Shorter"', () => {
  const press = (song: SongDoc, step: Step, direction: -1 | 1, id = 'a') => freeze(stepNote(song, 'T', id, step, direction));

  test('go to the next multiple of the step, and change no other note', () => {
    const song = songWith([[note('a', 0, 1, 5, 360), note('other', 240, 2, 1, 120)]]);
    expect(bars(press(song, 4, 1))).toEqual(['1:0+480:5 2:240+120:1']);
    expect(bars(press(song, 8, 1))).toEqual(['1:0+480:5 2:240+120:1']);
    expect(bars(press(song, 8, -1))).toEqual(['1:0+240:5 2:240+120:1']);
    expect(bars(press(song, 16, 1))).toEqual(['1:0+480:5 2:240+120:1']);
    expect(bars(press(song, 16, -1))).toEqual(['1:0+240:5 2:240+120:1']);
  });

  test('a note that is not longer than one step can\'t get shorter', () => {
    const song = songWith([[note('a', 0, 1, 5, 480)]]);
    expect(press(song, 4, -1)).toBe(song);
    expect(bars(press(song, 8, -1))).toEqual(['1:0+240:5']);
  });

  test('a longer note stops at the next note on its string', () => {
    const song = songWith([[note('a', 0, 1, 5), note('b', 360, 1, 7, 120)]]);
    const next = press(song, 8, 1);
    expect(bars(next)).toEqual(['1:0+360:5 1:360+120:7']);
    expect(press(next, 8, 1)).toBe(next);
    expect(press(next, 4, 1)).toBe(next);
  });

  test.each([
    ['4/4', fourFour, 1440, 480],
    ['3/4', threeFour, 960, 480],
    ['6/8', sixEight, 960, 480],
    ['7/8', sevenEight, 1440, 240],
  ])('%s: a longer note stops at the end of the bar', (_name, meter, tick, room) => {
    const song = songWith([[note('a', tick, 1, 5, 120)], []], meter);
    const next = press(song, 4, 1);
    expect(bars(next)).toEqual([`1:${tick}+${room}:5`, '']);
    expect(press(next, 4, 1)).toBe(next);
    valid(next);
  });

  test('an unknown note changes nothing', () => {
    const song = songWith([[note('a', 0, 1, 5)]]);
    expect(press(song, 8, 1, 'nope')).toBe(song);
    expect(press(song, 8, 1, 'u1')).toBe(song);
  });
});

describe('marks', () => {
  const link = (song: SongDoc, id: string, kind: Link) => freeze(toggleLink(song, 'T', id, kind));
  const linkOf = (song: SongDoc, id: string) => findNote(song, 'T', id)?.link;
  const can = (song: SongDoc, id: string) => canLink(tabIn(song), findNote(song, 'T', id)!);

  test('need a note before on the same string, with another fret, also across a bar line', () => {
    const song = songWith([
      [note('same', 480, 1, 5), note('first', 0, 1, 5), note('lone', 960, 2, 7)],
      [],
      [note('far', 0, 1, 8), note('farLone', 0, 3, 8)],
    ]);
    expect(['first', 'same', 'lone', 'far', 'farLone'].map((id) => can(song, id))).toEqual([false, false, false, true, false]);
    for (const id of ['first', 'same', 'lone', 'farLone'])
      for (const kind of ['slur', 'slide'] as const) expect(link(song, id, kind)).toBe(song);
    expect(linkOf(link(song, 'far', 'slur'), 'far')).toBe('slur');
  });

  test('the same mark again removes it, and the other one replaces it', () => {
    const song = songWith([[note('a', 0, 1, 5), note('b', 480, 1, 7)]]);
    const slur = link(song, 'b', 'slur');
    expect(findNote(slur, 'T', 'b')).toEqual(note('b', 480, 1, 7, 240, 'slur'));
    const slide = link(slur, 'b', 'slide');
    expect(linkOf(slide, 'b')).toBe('slide');
    const none = link(slide, 'b', 'slide');
    expect(findNote(none, 'T', 'b')).toEqual(note('b', 480, 1, 7));
    for (const next of [slur, slide, none]) valid(next);
  });

  test('unknown IDs change nothing', () => {
    const song = songWith([[note('a', 0, 1, 5), note('b', 480, 1, 7)]]);
    expect(link(song, 'nope', 'slur')).toBe(song);
    expect(toggleLink(song, 'nope', 'b', 'slur')).toBe(song);
    expect(toggleLink(song, 'U', 'b', 'slur')).toBe(song);
  });

  const marked = () => songWith([[note('a', 0, 1, 3), note('b', 480, 1, 5), note('c', 960, 1, 7, 240, 'slur')]]);

  test('after a change of fret, a hidden mark stays stored and comes back', () => {
    const equal = put(marked(), 480, 1, 7);
    expect(linkOf(equal, 'c')).toBe('slur');
    expect(shown(equal)).toEqual({});
    expect(can(equal, 'c')).toBe(false);
    expect(shown(put(equal, 480, 1, 9))).toEqual({ c: 'p' });
    expect(shown(put(equal, 960, 1, 9))).toEqual({ c: 'h' });
  });

  test('after deleting notes, the mark joins the note that is now before', () => {
    const joined = deleteNote(marked(), 'T', 'b');
    expect(shown(joined)).toEqual({ c: 'h' });
    const alone = freeze(deleteNote(joined, 'T', 'a'));
    expect(linkOf(alone, 'c')).toBe('slur');
    expect(shown(alone)).toEqual({});
    expect(shown(put(alone, 0, 1, 9))).toEqual({ c: 'p' });
  });

  test('a copied bar keeps the marks, and its first one can show', () => {
    const song = songWith([[note('a', 0, 1, 3, 240, 'slide'), note('b', 480, 1, 5, 240, 'slur')]]);
    const next = copyBar(song, 'T', 'T-m1', ids());
    expect(bars(next)).toEqual(['1:0+240:3:slide 1:480+240:5:slur', '1:0+240:3:slide 1:480+240:5:slur']);
    const [first, second] = [...tabIn(next).measures[1]!.notes].sort((a, b) => a.tick - b.tick);
    expect(shown(next)).toEqual({ b: 'h', [first!.id]: '\\', [second!.id]: 'h' });
  });
});

describe('bars', () => {
  const song = () => songWith([[note('a', 0, 1, 1)], [note('b', 0, 1, 2)]]);
  const barIds = (s: SongDoc) => tabIn(s).measures.map((m) => m.id);

  test.each([
    ['after the first', 'T-m1', ['T-m1', 'x1', 'T-m2']],
    ['after the last', 'T-m2', ['T-m1', 'T-m2', 'x1']],
    ['at the end', null, ['T-m1', 'T-m2', 'x1']],
  ])('an empty bar is added %s', (_name, after, expected) => {
    const next = addBar(song(), 'T', after, ids());
    expect(barIds(next)).toEqual(expected);
    expect(tabIn(next).measures.find((m) => m.id === 'x1')!.notes).toEqual([]);
    valid(next);
  });

  test('"A copied bar goes directly after the original, with new IDs"', () => {
    const before = song();
    const next = copyBar(before, 'T', 'T-m1', ids());
    expect(barIds(next)).toEqual(['T-m1', 'x1', 'T-m2']);
    expect(bars(next)).toEqual(['1:0+240:1', '1:0+240:1', '1:0+240:2']);
    expect(tabIn(next).measures[0]).toEqual(tabIn(before).measures[0]);
    expect(tabIn(next).measures[1]!.notes[0]!.id).not.toBe('a');
    valid(next); // every ID is unique
  });

  test('clearing a bar deletes its notes, also in the last bar that is left', () => {
    const next = freeze(clearBar(song(), 'T', 'T-m1'));
    expect(bars(next)).toEqual(['', '1:0+240:2']);
    expect(barIds(next)).toEqual(['T-m1', 'T-m2']);
    expect(clearBar(next, 'T', 'T-m1')).toBe(next);
    const one = songWith([[note('a', 0, 1, 1)]]);
    expect(bars(clearBar(one, 'T', 'T-m1'))).toEqual(['']);
  });

  test('a bar can be deleted, but not the last one that is left', () => {
    const next = freeze(deleteBar(song(), 'T', 'T-m1'));
    expect(barIds(next)).toEqual(['T-m2']);
    valid(next);
    expect(deleteBar(next, 'T', 'T-m2')).toBe(next);
  });

  test('"Another tuning never changes the fret numbers"', () => {
    const before = song();
    const next = setTuning(before, 'T', dropD);
    expect(tabIn(next).tuning).toEqual(dropD);
    expect(tabIn(next).measures).toEqual(tabIn(before).measures);
    valid(next);
  });

  test('the same tuning or another number of strings changes nothing', () => {
    const before = song();
    for (const tuning of [standard, [43, 38, 33, 28], [...standard, 35], []]) expect(setTuning(before, 'T', tuning)).toBe(before);
  });
});

describe('edits and the rest of the song', () => {
  const song = () => songWith([[note('a', 0, 1, 3), note('b', 480, 1, 5)], []]);
  const edits: [string, (s: SongDoc) => SongDoc][] = [
    ['putNote', (s) => putNote(s, 'T', place(960, 1), 4, 240, fresh)],
    ['deleteNote', (s) => deleteNote(s, 'T', 'a')],
    ['stepNote', (s) => stepNote(s, 'T', 'a', 8, 1)],
    ['toggleLink', (s) => toggleLink(s, 'T', 'b', 'slur')],
    ['addBar', (s) => addBar(s, 'T', null, fresh)],
    ['copyBar', (s) => copyBar(s, 'T', 'T-m1', fresh)],
    ['clearBar', (s) => clearBar(s, 'T', 'T-m1')],
    ['deleteBar', (s) => deleteBar(s, 'T', 'T-m1')],
    ['setTuning', (s) => setTuning(s, 'T', dropD)],
  ];

  test.each(edits)('%s: other blocks and sections keep their identity', (_name, edit) => {
    const before = song();
    const next = edit(before);
    expect(next).not.toBe(before);
    expect(next.sections[0]).toBe(before.sections[0]);
    expect(next.sections[2]).toBe(before.sections[2]);
    expect(next.sections[1]!.blocks).toHaveLength(4);
    for (const i of [1, 2, 3]) expect(next.sections[1]!.blocks[i]).toBe(before.sections[1]!.blocks[i]);
    valid(next);
  });

  const unknown: [string, (s: SongDoc) => SongDoc][] = ['nope', 'l1', 'P', 's2'].flatMap(
    (tab): [string, (s: SongDoc) => SongDoc][] => [
      [`putNote on ${tab}`, (s) => putNote(s, tab, place(960, 1), 4, 240, ids())],
      [`deleteNote on ${tab}`, (s) => deleteNote(s, tab, 'a')],
      [`stepNote on ${tab}`, (s) => stepNote(s, tab, 'a', 8, 1)],
      [`toggleLink on ${tab}`, (s) => toggleLink(s, tab, 'b', 'slur')],
      // Piano notes have bars too, so P is only unknown to the functions for tabs.
      ...(tab === 'P' ? [] : [[`addBar on ${tab}`, (s) => addBar(s, tab, null, ids())] as [string, (s: SongDoc) => SongDoc]]),
      [`copyBar on ${tab}`, (s) => copyBar(s, tab, 'T-m1', ids())],
      [`clearBar on ${tab}`, (s) => clearBar(s, tab, 'T-m1')],
      [`deleteBar on ${tab}`, (s) => deleteBar(s, tab, 'T-m1')],
      [`setTuning on ${tab}`, (s) => setTuning(s, tab, dropD)],
    ],
  );

  test.each([
    ...unknown,
    ['addBar after an unknown bar', (s: SongDoc) => addBar(s, 'T', 'nope', ids())],
    ['addBar after a bar of another tab', (s: SongDoc) => addBar(s, 'T', 'U-m1', ids())],
    ['copyBar of an unknown bar', (s: SongDoc) => copyBar(s, 'T', 'nope', ids())],
    ['clearBar of an unknown bar', (s: SongDoc) => clearBar(s, 'T', 'nope')],
    ['deleteBar of an unknown bar', (s: SongDoc) => deleteBar(s, 'T', 'nope')],
    ['deleteBar of a bar of another tab', (s: SongDoc) => deleteBar(s, 'T', 'U-m1')],
  ] as [string, (s: SongDoc) => SongDoc][])('%s changes nothing', (_name, edit) => {
    const before = song();
    expect(edit(before)).toBe(before);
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
    expect(states.length).toBeGreaterThan(5);
    expect(change(history, deleteNote(history.present, 'T', 'nope'))).toBe(history);
    for (let i = states.length - 2; i >= 0; i--) {
      history = undo(history);
      expect(history.present).toBe(states[i]);
    }
    expect(undo(history)).toBe(history);
  });
});

// Thousands of random edits, each compared with the same edit worked out from the rules.

type ModelNote = { id: string; tick: number; durationTicks: number; string: number; fret: number; link: Link | null };
type ModelTab = { id: string; tuning: number[]; time: string; measures: { id: string; notes: ModelNote[] }[] };
type ModelBlock = ModelTab | { id: string; other: string };
type Model = { rest: string; sections: { id: string; label: string; blocks: ModelBlock[] }[] };

const isTab = (block: ModelBlock): block is ModelTab => 'tuning' in block;
const inOrder = (notes: ModelNote[]) => notes.sort((a, b) => a.string - b.string || a.tick - b.tick);

/** The song as plain data. An ID that isn't known yet, so a new one, reads as "*". */
function modelOf(song: SongDoc, known: (id: string) => boolean = () => true): Model {
  const name = (id: string) => (known(id) ? id : '*');
  return {
    rest: JSON.stringify([song.schemaVersion, song.id, song.meta]),
    sections: song.sections.map((section) => ({
      id: name(section.id),
      label: known(section.id) ? section.label : '?',
      blocks: section.blocks.map((block): ModelBlock => {
        if (block.type !== 'tab') return { id: name(block.id), other: JSON.stringify(block) };
        return {
          id: name(block.id),
          tuning: [...block.tuning],
          time: `${block.timeSignature.beats}/${block.timeSignature.unit}`,
          measures: block.measures.map((m) => ({
            id: name(m.id),
            notes: inOrder(
              m.notes.map((n) => ({
                id: name(n.id),
                tick: n.tick,
                durationTicks: n.durationTicks,
                string: n.string,
                fret: n.fret,
                link: n.link ?? null,
              })),
            ),
          })),
        };
      }),
    })),
  };
}

function allIds(song: SongDoc): Set<string> {
  const found = new Set<string>();
  for (const section of song.sections) {
    found.add(section.id);
    for (const block of section.blocks) {
      found.add(block.id);
      if (block.type === 'lyric' || block.type === 'chart') continue;
      for (const m of block.measures) [m, ...m.notes].forEach((x) => found.add(x.id));
    }
  }
  return found;
}

/** "A mark without a note before it, or with the same fret as that note, ... can't be added." */
function linkable(tab: TabBlock, noteId: string): boolean {
  const last = new Map<number, number>();
  for (const m of tab.measures)
    for (const n of [...m.notes].sort((a, b) => a.tick - b.tick)) {
      if (n.id === noteId) return last.has(n.string) && last.get(n.string) !== n.fret;
      last.set(n.string, n.fret);
    }
  return false;
}

function overlaps(song: SongDoc): string[] {
  const found: string[] = [];
  for (const block of song.sections.flatMap((s) => s.blocks))
    if (block.type === 'tab')
      for (const m of block.measures)
        for (const a of m.notes)
          for (const b of m.notes)
            if (a !== b && a.string === b.string && a.tick <= b.tick && a.tick + a.durationTicks > b.tick)
              found.push(`${a.id} and ${b.id} overlap`);
  return found;
}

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

const tunings = [standard, dropD, [63, 58, 54, 49, 44, 39], [62, 59, 55, 50, 43, 38], [62, 57, 55, 50, 45, 38], [43, 38, 33, 28]];
const operations = [
  ...Array<string>(14).fill('put'),
  ...Array<string>(6).fill('step'),
  ...Array<string>(5).fill('link'),
  ...Array<string>(3).fill('delete'),
  'addBar', 'addBar', 'copyBar', 'copyBar', 'clearBar', 'deleteBar', 'deleteBar', 'deleteBar', 'setTuning', 'addTab',
];

/** One random edit: what to call, and what the song must look like afterwards. */
function randomEdit(song: SongDoc, random: Random, newId: () => string) {
  const tabs = song.sections.flatMap((s) => s.blocks).flatMap((b) => (b.type === 'tab' ? [b] : []));
  const tab = pick(random, tabs);
  const barLength = ticksPerMeasure(tab.timeSignature);
  const bar = pick(random, tab.measures);
  const notes = tab.measures.flatMap((m) => m.notes);
  const target = notes.length ? pick(random, notes) : undefined;
  const orUnknown = (id: string) => (random() < 0.03 ? 'nope' : id);
  const tabId = orUnknown(tab.id);
  const barId = orUnknown(bar.id);
  const noteId = orUnknown(target?.id ?? 'nope');

  let operation = pick(random, operations);
  if ((operation === 'addBar' || operation === 'copyBar') && tab.measures.length >= 6) operation = 'deleteBar';
  if (operation === 'addTab' && tabs.length >= 4) operation = 'put';
  // Whether a hidden mark can be changed isn't written down, so it isn't tried.
  if (operation === 'link' && target?.link && !linkable(tab, target.id)) operation = 'put';

  const model = modelOf(song);
  const modelTab = model.sections.flatMap((s) => s.blocks).filter(isTab).find((t) => t.id === tabId);
  const at = modelTab?.measures.findIndex((m) => m.id === barId) ?? -1;
  const holder = modelTab?.measures.find((m) => m.notes.some((n) => n.id === noteId));
  const held = holder?.notes.find((n) => n.id === noteId);
  const done = (label: string, call: () => SongDoc) => ({ label, call, model });

  switch (operation) {
    case 'put': {
      const onNote = target && random() < 0.3 ? target : undefined;
      const where = onNote ? tab.measures.find((m) => m.notes.includes(onNote))! : bar;
      const spot = {
        barId: orUnknown(where.id),
        tick: onNote?.tick ?? 120 * (Math.floor(random() * (barLength / 120 + 2)) - 1),
        string: onNote?.string ?? (random() < 0.05 ? pick(random, [0, 7]) : 1 + Math.floor(random() * 6)),
      };
      const fret = random() < 0.04 ? pick(random, [-1, 25]) : random() < 0.6 ? pick(random, [0, 2, 5]) : Math.floor(random() * 25);
      const length = random() < 0.05 ? 3840 : 120 * (1 + Math.floor(random() * 8));
      const measure = modelTab?.measures.find((m) => m.id === spot.barId);
      if (measure && spot.tick >= 0 && spot.tick < barLength && spot.string >= 1 && spot.string <= 6 && fret >= 0 && fret <= 24) {
        const same = measure.notes.filter((n) => n.string === spot.string);
        const there = same.find((n) => n.tick === spot.tick);
        if (there) there.fret = fret;
        else {
          const end = Math.min(barLength, ...same.filter((n) => n.tick > spot.tick).map((n) => n.tick));
          for (const n of same)
            if (n.tick < spot.tick && n.tick + n.durationTicks > spot.tick) n.durationTicks = spot.tick - n.tick;
          measure.notes.push({ ...spot, id: '*', durationTicks: Math.min(length, end - spot.tick), fret, link: null } as ModelNote);
          measure.notes = inOrder(measure.notes.map(({ id, tick, durationTicks, string, fret: f, link }) => ({ id, tick, durationTicks, string, fret: f, link })));
        }
      }
      return done(`putNote ${tabId} ${JSON.stringify(spot)} fret ${fret} length ${length}`, () =>
        putNote(song, tabId, spot, fret, length, newId),
      );
    }
    case 'delete':
      if (holder) holder.notes = holder.notes.filter((n) => n.id !== noteId);
      return done(`deleteNote ${tabId} ${noteId}`, () => deleteNote(song, tabId, noteId));
    case 'step': {
      const step = pick<Step>(random, [4, 8, 16]);
      const direction = pick<-1 | 1>(random, [-1, 1]);
      if (holder && held) {
        const size = 1920 / step;
        const later = holder.notes.filter((n) => n.string === held.string && n.tick > held.tick);
        const room = Math.min(barLength, ...later.map((n) => n.tick)) - held.tick;
        if (direction === 1) held.durationTicks = Math.min(room, (Math.floor(held.durationTicks / size) + 1) * size);
        else if (held.durationTicks > size) held.durationTicks = (Math.ceil(held.durationTicks / size) - 1) * size;
      }
      return done(`stepNote ${tabId} ${noteId} 1/${step} ${direction}`, () => stepNote(song, tabId, noteId, step, direction));
    }
    case 'link': {
      const kind = pick<Link>(random, ['slur', 'slide']);
      if (held) {
        if (held.link === kind) held.link = null;
        else if (linkable(tab, noteId)) held.link = kind;
      }
      return done(`toggleLink ${tabId} ${noteId} ${kind}`, () => toggleLink(song, tabId, noteId, kind));
    }
    case 'addBar': {
      const after = random() < 0.3 ? null : barId;
      if (modelTab && (after === null || at >= 0))
        modelTab.measures.splice(after === null ? modelTab.measures.length : at + 1, 0, { id: '*', notes: [] });
      return done(`addBar ${tabId} after ${after}`, () => addBar(song, tabId, after, newId));
    }
    case 'copyBar':
      if (modelTab && at >= 0) {
        const copied = modelTab.measures[at]!.notes.map((n) => ({ ...n, id: '*' }));
        modelTab.measures.splice(at + 1, 0, { id: '*', notes: copied });
      }
      return done(`copyBar ${tabId} ${barId}`, () => copyBar(song, tabId, barId, newId));
    case 'clearBar':
      if (modelTab && at >= 0) modelTab.measures[at]!.notes = [];
      return done(`clearBar ${tabId} ${barId}`, () => clearBar(song, tabId, barId));
    case 'deleteBar':
      if (modelTab && at >= 0 && modelTab.measures.length > 1) modelTab.measures.splice(at, 1);
      return done(`deleteBar ${tabId} ${barId}`, () => deleteBar(song, tabId, barId));
    case 'setTuning': {
      const tuning = pick(random, tunings);
      if (modelTab && tuning.length === modelTab.tuning.length) modelTab.tuning = [...tuning];
      return done(`setTuning ${tabId} ${tuning.join()}`, () => setTuning(song, tabId, tuning));
    }
    default: {
      const places = song.sections.flatMap((s) => [s.id, ...s.blocks.filter((b) => b.type !== 'piano').map((b) => b.id)]);
      const chosen = random() < 0.2 ? null : pick(random, places);
      const added: ModelTab = {
        id: '*',
        tuning: [...standard],
        time: `${song.meta.timeSignature.beats}/${song.meta.timeSignature.unit}`,
        measures: Array.from({ length: 4 }, () => ({ id: '*', notes: [] })),
      };
      if (chosen === null) model.sections.push({ id: '*', label: '?', blocks: [added] });
      for (const section of model.sections) {
        if (section.id === chosen) section.blocks.push(added);
        const index = section.blocks.findIndex((b) => b.id === chosen);
        if (index >= 0) section.blocks.splice(index + 1, 0, added);
      }
      return done(`addTab ${chosen}`, () => addTab(song, chosen, newId));
    }
  }
}

/** Everything that must hold after one edit. */
function faults(before: SongDoc, after: SongDoc, expected: Model, frozenText: string): string[] {
  const found: string[] = [];
  if (JSON.stringify(before) !== frozenText) found.push('the input was changed');
  found.push(...(songSchema.safeParse(after).error?.issues.map((i) => i.message) ?? []), ...overlaps(after));
  const known = allIds(before);
  const got = JSON.stringify(modelOf(after, (id) => known.has(id)));
  const want = JSON.stringify(expected);
  if (got !== want) found.push('not what the rules give', `got  ${got}`, `want ${want}`);
  const unchanged = JSON.stringify(modelOf(after)) === JSON.stringify(modelOf(before));
  if (unchanged && after !== before) found.push('equal content, but another object');
  // What an edit leaves alone stays the same object.
  for (const section of before.sections) {
    const now = after.sections.find((s) => s.id === section.id);
    if (!now) found.push(`section ${section.id} is gone`);
    else if (JSON.stringify(now) === JSON.stringify(section) && now !== section) found.push(`section ${section.id} was copied`);
    else
      for (const block of section.blocks) {
        const same = now.blocks.find((b) => b.id === block.id);
        if (same !== block && JSON.stringify(same) === JSON.stringify(block)) found.push(`block ${block.id} was copied`);
      }
  }
  return found;
}

describe('thousands of random edits', () => {
  test.each(meters)('%s: valid, no overlaps, as the rules say, and undone one by one', (_name, meter) => {
    for (const seed of [1, 2, 3]) {
      const random = seeded(seed * 1000 + meter.beats);
      const newId = ids('r');
      let history = startHistory(songWith([[], []], meter));
      const earlier: string[] = [];
      let changes = 0;
      for (let i = 0; i < 400; i++) {
        const song = history.present;
        const text = JSON.stringify(song);
        const edit = randomEdit(song, random, newId);
        let problems: string[];
        let result = song;
        try {
          result = freeze(edit.call());
          problems = faults(song, result, edit.model, text);
        } catch (error) {
          problems = [String(error)];
        }

        const next = change(history, result);
        if (result === song) {
          if (next !== history) problems.push('an edit without a change became a step');
        } else {
          changes++;
          earlier.push(text);
          if (undo(next).present !== song) problems.push('undo does not give the earlier song');
          if (redo(undo(next)).present !== result) problems.push('redo does not give the later song');
        }
        history = next;

        // The finders agree with the song.
        for (const block of result.sections.flatMap((s) => s.blocks)) {
          if (block.type !== 'tab' || !block.measures.some((m) => m.notes.length)) continue;
          const m = pick(random, block.measures.filter((x) => x.notes.length));
          const n = pick(random, m.notes);
          if (findTab(result, block.id) !== block) problems.push('findTab');
          if (findNote(result, block.id, n.id) !== n) problems.push('findNote');
          if (noteAt(block, { barId: m.id, tick: n.tick, string: n.string }) !== n) problems.push('noteAt');
          if (canLink(block, n) !== linkable(block, n.id)) problems.push(`canLink of ${n.id}`);
        }
        if (problems.length) expect([`seed ${seed}, edit ${i}: ${edit.label}`, ...problems]).toEqual([]);
      }
      expect(changes).toBeGreaterThan(150);

      // "The last 100 steps are kept."
      for (let back = 1; back <= 100; back++) {
        history = undo(history);
        expect(JSON.stringify(history.present)).toBe(earlier[earlier.length - back]);
      }
      expect(undo(history)).toBe(history);
    }
  });
});
