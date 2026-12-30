// Written from "Music files" in PLAN.md, not from the code. All music here is invented.
import { openMusicFile } from '@/import/open-file';
import { FileProblem, toSections, type Rounding, type Score } from '@/import/score';

/** An event at a time in ticks. Without a status byte, it uses running status. */
type Event = [tick: number, bytes: number[]];

const whole = (value: number) => {
  if (!Number.isInteger(value) || value < 0) throw new Error(`Bad time: ${value}`);
  return value;
};
const variable = (value: number): number[] => {
  const bytes = [whole(value) & 0x7f];
  for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
};
const number = (value: number, size: number) => Array.from({ length: size }, (_, i) => (value >> (8 * (size - 1 - i))) & 0xff);
const chunk = (name: string, body: number[]) => [...[...name].map((c) => c.charCodeAt(0)), ...number(body.length, 4), ...body];
const track = (events: Event[]) => {
  let now = 0;
  const body = events.flatMap(([tick, bytes]) => {
    const delta = variable(tick - now);
    now = tick;
    return [...delta, ...bytes];
  });
  return chunk('MTrk', [...body, 0, 0xff, 0x2f, 0]);
};
const midi = (tracks: Event[][], { format = tracks.length > 1 ? 1 : 0, division = 480 } = {}) =>
  new Uint8Array([...chunk('MThd', [...number(format, 2), ...number(tracks.length, 2), ...number(division, 2)]), ...tracks.flatMap(track)]);

const on = (tick: number, key: number, channel = 0, velocity = 80): Event => [tick, [0x90 + channel, key, velocity]];
const off = (tick: number, key: number, channel = 0): Event => [tick, [0x80 + channel, key, 0]];
const meta = (tick: number, type: number, data: number[]): Event => [tick, [0xff, type, ...variable(data.length), ...data]];
const named = (name: string) => meta(0, 3, [...name].map((c) => c.charCodeAt(0)));
const tempo = (tick: number, bpm: number) => meta(tick, 0x51, number(Math.round(60_000_000 / bpm), 3));
const meter = (tick: number, beats: number, unit = 4) => meta(tick, 0x58, [beats, Math.log2(unit), 24, 8]);
const key = (sharps: number, minor = 0) => meta(0, 0x59, [sharps & 0xff, minor]);

type Played = [start: number, end: number, key: number];
/** Events of notes in the order of time, with releases first. */
const played = (notes: Played[], channel = 0): Event[] =>
  notes
    .flatMap(([s, e, k]) => [on(s, k, channel), off(e, k, channel)])
    .sort((a, b) => a[0] - b[0] || (a[1][0]! & 0xf0) - (b[1][0]! & 0xf0));

const plain: Rounding = { shortest: 16, triplets: false };
const open = (bytes: Uint8Array, rounding: Rounding = plain) => openMusicFile(bytes).score(rounding);
const notesOf = (score: Score, part = 0) => [...score.parts[part]!.notes].sort((a, b) => a.start - b.start || a.midi - b.midi).map((x) => [x.start, x.end, x.midi]);
const meters = (score: Score) => score.bars.map((b) => `${b.timeSignature.beats}/${b.timeSignature.unit}`);
const starts = (notes: Played[], rounding: Rounding, ...events: Event[]) => notesOf(open(midi([[...events, ...played(notes)]]), rounding)).map((x) => x[0]);
/** Notes of a length, one after the other. */
const line = (at: number[], length: number): Played[] => at.map((s, i) => [s, s + length, 60 + (i % 5)]);

describe('MIDI files', () => {
  const simple = [[0, 480, 60], [480, 960, 62]];

  test('format 0, with running status and note-on with velocity 0', () => {
    const events: Event[] = [on(0, 60), [480, [60, 0]], [480, [62, 80]], [960, [62, 0]]];
    expect(notesOf(open(midi([events])))).toEqual(simple);
    expect(notesOf(open(midi([[on(0, 60), on(480, 60, 0, 0), on(480, 62), off(960, 62)]])))).toEqual(simple);
  });

  test('other ticks per quarter note become 480', () => {
    expect(notesOf(open(midi([played([[0, 96, 60], [96, 192, 62]])], { division: 96 })))).toEqual(simple);
  });

  test('format 1: parts are named after their tracks', () => {
    const score = open(midi([[tempo(0, 100)], [named('Flute'), ...played([[0, 480, 72]])], [named('Cello'), ...played([[0, 480, 48]], 1)], [...played([[0, 480, 60]], 2)]]));
    expect(score.parts).toHaveLength(3);
    expect(score.parts[0]!.name).toContain('Flute');
    expect(score.parts[1]!.name).toContain('Cello');
    expect(score.parts[2]!.name).toMatch(/\d/);
    expect(new Set(score.parts.map((p) => p.instrument)).size).toBe(3);
  });

  test('a track with several channels is one part for each', () => {
    expect(open(midi([[...played([[0, 480, 72]], 0), ...played([[480, 960, 48]], 1)]])).parts).toHaveLength(2);
  });

  test('two tracks with the same name, channel and instrument are two staves, the higher first', () => {
    const keys = (at: number) => [named('Keys'), ...played([[0, 480, at]])];
    const score = open(midi([keys(48), keys(72), [named('Bells'), ...played([[0, 480, 84]], 3)]]));
    const staves = score.parts.filter((p) => p.name.includes('Keys'));
    expect(staves.map((p) => p.notes[0]!.midi)).toEqual([72, 48]);
    expect(staves[0]!.instrument).toBe(staves[1]!.instrument);
  });

  test('two parts of a file that has only two are two staves', () => {
    const score = open(midi([[named('Low'), ...played([[0, 480, 40]])], [named('High'), ...played([[0, 480, 76]], 1)]]));
    expect(score.parts.map((p) => p.notes[0]!.midi)).toEqual([76, 40]);
    expect(score.parts[0]!.instrument).toBe(score.parts[1]!.instrument);
  });

  test('drums are left out and counted', () => {
    const score = open(midi([[...played([[0, 480, 60]]), ...played([[480, 600, 36], [960, 1080, 38], [1440, 1560, 42]], 9)]]));
    expect(score.parts).toHaveLength(1);
    expect(notesOf(score)).toEqual([[0, 480, 60]]);
    expect(score.notes.join('\n')).toMatch(/3 .*(drum|percussion)/i);
  });

  test('the first tempo and key, and the speed change is said', () => {
    const score = open(midi([[tempo(0, 96), key(-1, 1), ...played([[0, 480, 60]]), tempo(960, 140)]]));
    expect([score.bpm, score.key]).toEqual([96, 'Dm']);
    expect(score.notes.join('\n')).toMatch(/speed changes/i);
    expect(open(midi([[key(3), ...played([[0, 480, 60]])]])).key).toBe('A');
  });
});

describe('MIDI bars', () => {
  test('time signatures', () => {
    const score = open(midi([[meter(0, 3), on(0, 60), off(1440, 60), on(1440, 61), off(2880, 61), meter(2880, 4), on(2880, 62), off(4800, 62)]]));
    expect(meters(score)).toEqual(['3/4', '3/4', '4/4']);
    expect(notesOf(score).map((x) => x[0])).toEqual([0, 1440, 2880]);
  });

  test('a first time signature for one shorter bar is an upbeat', () => {
    const score = open(midi([[meter(0, 1), on(0, 67), off(480, 67), meter(480, 4), on(480, 60), off(2400, 60)]]));
    expect(meters(score)).toEqual(['4/4', '4/4']);
    expect(notesOf(score)).toEqual([[1440, 1920, 67], [1920, 3840, 60]]);
  });

  test('a change in the middle of a bar fills that bar up with a rest', () => {
    const score = open(midi([[meter(0, 4), on(0, 60), off(1920, 60), on(1920, 61), off(2880, 61), meter(2880, 3), on(2880, 62), off(4320, 62)]]));
    expect(meters(score)).toEqual(['4/4', '4/4', '3/4']);
    expect(notesOf(score)).toEqual([[0, 1920, 60], [1920, 2880, 61], [3840, 5280, 62]]);
  });
});

describe('MIDI rounding', () => {
  test.each([[8, 240], [16, 120], [32, 120]] as const)('to the shortest note 1/%i', (shortest, expected) => {
    expect(starts([[130, 960, 60]], { shortest, triplets: false })).toEqual([expected]);
  });

  test('every note keeps at least the shortest length', () => {
    expect(notesOf(open(midi([played([[0, 10, 60]])])))).toEqual([[0, 120, 60]]);
    expect(notesOf(open(midi([played([[0, 10, 60]])]), { shortest: 8, triplets: false }))).toEqual([[0, 240, 60]]);
  });

  test('triplets of three, and of six from 1/16 on', () => {
    const three = line([0, 160, 320], 160);
    expect(starts(three, { shortest: 8, triplets: true })).toEqual([0, 160, 320]);
    expect(starts(three, plain)).toEqual([0, 120, 360]);
    expect(starts(line([0, 80, 160, 240, 320, 400], 80), { shortest: 16, triplets: true })).toEqual([0, 80, 160, 240, 320, 400]);
  });

  test('straight notes stay straight with triplets on', () => {
    expect(starts(line([0, 240, 480, 600, 720], 120), { shortest: 16, triplets: true })).toEqual([0, 240, 480, 600, 720]);
  });

  test.each([[6, 8], [9, 8], [12, 8]])('no triplets in %i/%i', (beats, unit) => {
    for (const start of starts(line([0, 160, 320], 160), { shortest: 16, triplets: true }, meter(0, beats, unit))) expect(start! % 120).toBe(0);
  });

  test('a small gap is closed up to the next note', () => {
    expect(notesOf(open(midi([played([[0, 440, 60], [480, 960, 62]])]), { shortest: 32, triplets: false }))[0]).toEqual([0, 480, 60]);
  });

  test('a small gap is closed up to the next beat', () => {
    // 1860 of 1920 ticks: the gap of 60 is well within an eighth of the length.
    expect(notesOf(open(midi([played([[0, 1860, 60]])]), { shortest: 32, triplets: false }))).toEqual([[0, 1920, 60]]);
  });

  test('a larger gap stays', () => {
    expect(notesOf(open(midi([played([[0, 240, 60], [480, 960, 62]])])))[0]).toEqual([0, 240, 60]);
  });

  test('a key pressed again ends the first note there', () => {
    const score = open(midi([[on(0, 60), on(480, 60), off(960, 60)]]));
    const { sections } = toSections(score, { [score.parts[0]!.id]: 'R' }, (() => { let i = 0; return () => `i${++i}`; })());
    const notes = sections.flatMap((s) => s.blocks).flatMap((b) => (b.type === 'piano' ? b.measures[0]!.notes : []));
    expect(notes.map((x) => [x.tick, x.durationTicks])).toEqual([[0, 480], [480, 480]]);
  });

  test('the preview counts moved and merged notes', () => {
    const moved = open(midi([played([[0, 480, 60], [600, 960, 62]])]), { shortest: 8, triplets: false });
    expect(moved.notes.join('\n')).toMatch(/\b1 note\b/i);
    const merged = open(midi([[on(0, 60), off(10, 60), on(20, 60), off(480, 60)]]), { shortest: 8, triplets: false });
    expect(merged.parts[0]!.notes).toHaveLength(1);
    expect(merged.notes.join('\n')).toMatch(/\b1\b/);
  });
});

describe('the suggested rounding', () => {
  const suggested = (notes: Played[]) => openMusicFile(midi([played(notes)])).rounding;
  const every = (step: number, offsets: number[]) => line(offsets.map((offset, i) => i * step + offset), 100);

  test('is the longest that moves no start by more than 1/64, without triplets', () => {
    expect(suggested(line([0, 480, 960, 1440], 480))).toEqual({ shortest: 8, triplets: false });
    expect(suggested(every(480, [30, 0, 30, 0, 20]))).toEqual({ shortest: 8, triplets: false });
    expect(suggested(line([0, 120, 240, 360, 480], 120))).toEqual({ shortest: 16, triplets: false });
  });

  test('1/32 has to be within half of that', () => {
    expect(suggested(line([0, 60, 120, 180, 240], 60))).toEqual({ shortest: 32, triplets: false });
  });

  test('uses triplets when only they fit', () => {
    expect(suggested(line([0, 160, 320, 480, 640, 800], 160))).toEqual({ shortest: 8, triplets: true });
  });

  test('is 1/16 when nothing fits', () => {
    expect(suggested(every(480, Array<number>(12).fill(40)))?.shortest).toBe(16);
  });
});

describe('refused MIDI files', () => {
  const good = midi([played([[0, 480, 60], [480, 960, 62]])]);

  test.each([
    ['cut off', good.slice(0, good.length - 7)],
    ['cut off in the header', good.slice(0, 9)],
    ['SMPTE time', midi([played([[0, 480, 60]])], { division: 0xe728 })],
    ['format 2', midi([played([[0, 480, 60]])], { format: 2 })],
    ['only drums', midi([played([[0, 480, 36]], 9)])],
    ['no notes', midi([[tempo(0, 90)]])],
  ])('%s', (_, bytes) => {
    expect(() => openMusicFile(bytes).score(plain)).toThrow(FileProblem);
  });
});
