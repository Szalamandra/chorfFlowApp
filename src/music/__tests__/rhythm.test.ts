// Tests written from PLAN.md, "Piano notes: as sheet music" (480 ticks are a quarter note).
import { writeBar } from '@/music/rhythm';
import type { TimeSignature } from '@/song/schema';

type Result = ReturnType<typeof writeBar>;
type Item = Result['voices'][number][number];
type Input = [tick: number, durationTicks: number, midi?: number];

const ts = (text: string): TimeSignature => {
  const [beats, unit] = text.split('/').map(Number);
  return { beats: beats!, unit: unit as TimeSignature['unit'] };
};
const barTicks = ({ beats, unit }: TimeSignature) => (beats * 1920) / unit;

/** Notes get the ids n0, n1, ... and, unless given, different keys. */
const notesOf = (inputs: Input[]) =>
  inputs.map(([tick, durationTicks, midi], i) => ({ id: `n${i}`, tick, durationTicks, midi: midi ?? 60 + i }));

const write = (signature: string, inputs: Input[]) => writeBar(notesOf(inputs), ts(signature));

const items = (result: Result): Item[] => result.voices.flat().sort((a, b) => a.tick - b.tick);
const rests = (result: Result) => items(result).filter((item) => item.notes.length === 0);
const sounding = (result: Result) => items(result).filter((item) => item.notes.length > 0);
const partsOf = (result: Result, id: string) => items(result).filter((item) => item.notes.some((n) => n.id === id));
/** "tick+ticks=value", with a dot for a dotted value. */
const text = (item: Item) => `${item.tick}+${item.ticks}=${item.value}${item.dotted ? '.' : ''}`;
const written = (result: Result, id = 'n0') => partsOf(result, id).map(text);

/** Every problem with how one note is split: length, contiguity, begins and ties. */
function noteProblems(result: Result, note: { id: string; tick: number; durationTicks: number; midi: number }) {
  const problems: string[] = [];
  const parts = partsOf(result, note.id);
  const sum = parts.reduce((total, part) => total + part.ticks, 0);
  if (sum !== note.durationTicks) problems.push(`${note.id}: parts add up to ${sum}, not ${note.durationTicks}`);
  let at = note.tick;
  parts.forEach((part, i) => {
    if (part.tick !== at) problems.push(`${note.id}: part ${i} starts at ${part.tick}, expected ${at}`);
    at = part.tick + part.ticks;
    const head = part.notes.find((n) => n.id === note.id)!;
    if (head.midi !== note.midi) problems.push(`${note.id}: part ${i} has midi ${head.midi}`);
    if (head.begins !== (i === 0)) problems.push(`${note.id}: part ${i} begins=${head.begins}`);
    if (head.tied !== i < parts.length - 1) problems.push(`${note.id}: part ${i} tied=${head.tied}`);
  });
  return problems;
}

const expectWholeNotes = (result: Result, inputs: Input[]) =>
  expect(notesOf(inputs).flatMap((note) => noteProblems(result, note))).toEqual([]);

describe('"Values go from a whole note to 1/32, with at most one dot"', () => {
  test.each<[string, string, number, string]>([
    ['whole', '4/4', 1920, '0+1920=1'],
    ['half', '4/4', 960, '0+960=2'],
    ['quarter', '4/4', 480, '0+480=4'],
    ['eighth', '4/4', 240, '0+240=8'],
    ['sixteenth', '4/4', 120, '0+120=16'],
    ['thirty-second', '4/4', 60, '0+60=32'],
    ['dotted whole', '12/8', 2880, '0+2880=1.'],
    ['dotted half', '4/4', 1440, '0+1440=2.'],
    ['dotted quarter', '4/4', 720, '0+720=4.'],
    ['dotted eighth', '4/4', 360, '0+360=8.'],
    ['dotted sixteenth', '4/4', 180, '0+180=16.'],
  ])('%s', (_name, signature, duration, expected) => {
    // A second note fills up to the next quarter, so the rest of the bar can be written.
    const inputs: Input[] = [[0, duration]];
    if (duration % 480 !== 0) inputs.push([duration, Math.ceil(duration / 480) * 480 - duration]);
    const result = write(signature, inputs);
    expect(written(result)).toEqual([expected]);
    expect(result.rounded).toBe(false);
    expectWholeNotes(result, inputs);
  });

  test.each([
    ['4/4', 840], // two dots would be needed
    ['4/4', 600], // quarter and sixteenth
    ['4/4', 1800],
    ['5/8', 1200],
    ['9/8', 2160],
  ])('"A length that needs more is written as tied notes": %s, %i ticks', (signature, duration) => {
    const result = write(signature, [[0, duration]]);
    expect(partsOf(result, 'n0').length).toBeGreaterThan(1);
    expectWholeNotes(result, [[0, duration]]);
    expect(result.rounded).toBe(false);
  });
});

describe('cutting and ties', () => {
  test.each<[signature: string, why: string, tick: number, duration: number, expected: string[]]>([
    ['4/4', 'half from beat 1 hides beat 2', 0, 960, ['0+960=2']],
    ['4/4', 'half from beat 3 ends the bar', 960, 960, ['960+960=2']],
    ['4/4', 'dotted half from the start of the bar', 0, 1440, ['0+1440=2.']],
    ['4/4', 'dotted half that ends the bar', 480, 1440, ['480+1440=2.']],
    ['4/4', 'dotted quarter from beat 1', 0, 720, ['0+720=4.']],
    ['4/4', 'dotted quarter from beat 3', 960, 720, ['960+720=4.']],
    ['4/4', 'dotted quarter that ends on the middle', 240, 720, ['240+720=4.']],
    ['4/4', 'the quarter in 1/8 1/4 1/8', 240, 480, ['240+480=4']],
    ['4/4', 'the same in the second half', 1200, 480, ['1200+480=4']],
    ['4/4', 'half around the middle (1/4 1/2 1/4)', 480, 960, ['480+960=2']],
    ['4/4', 'quarter around the middle is too short to hide it', 720, 480, ['720+240=8', '960+240=8']],
    ['4/4', 'dotted quarter from beat 2 would hide the middle', 480, 720, ['480+480=4', '960+240=8']],
    ['4/4', 'eighth around a beat is too short to hide it', 360, 240, ['360+120=16', '480+120=16']],
    ['4/4', 'quarter from a sixteenth is cut at the beat', 360, 480, ['360+120=16', '480+360=8.']],
    ['4/4', 'from the second eighth over the middle', 240, 960, ['240+720=4.', '960+240=8']],
    ['4/4', 'two dotted quarters around the middle', 240, 1440, ['240+720=4.', '960+720=4.']],
    ['4/4', 'eighth inside a beat over the half beat', 120, 240, ['120+240=8']],
    ['3/4', 'dotted half fills the bar', 0, 1440, ['0+1440=2.']],
    ['3/4', 'half from beat 2, no middle in three beats', 480, 960, ['480+960=2']],
    ['3/4', 'dotted quarter from beat 2', 480, 720, ['480+720=4.']],
    ['3/4', 'the quarter in 1/8 1/4 1/8', 240, 480, ['240+480=4']],
    ['3/4', 'quarter around beat 3', 720, 480, ['720+480=4']],
    ['2/4', 'half fills the bar', 0, 960, ['0+960=2']],
    ['2/4', 'the quarter in 1/8 1/4 1/8', 240, 480, ['240+480=4']],
    ['2/4', 'dotted quarter that ends the bar', 240, 720, ['240+720=4.']],
    ['2/2', 'whole fills the bar', 0, 1920, ['0+1920=1']],
    ['2/2', 'half around beat 2', 480, 960, ['480+960=2']],
    ['2/2', 'quarter around beat 2 is too short', 720, 480, ['720+240=8', '960+240=8']],
    ['2/2', 'half from the second eighth is cut at beat 2', 240, 960, ['240+720=4.', '960+240=8']],
    ['6/8', 'dotted half from beat to beat', 0, 1440, ['0+1440=2.']],
    ['6/8', 'dotted quarter is a beat', 720, 720, ['720+720=4.']],
    ['6/8', 'quarter inside a beat', 240, 480, ['240+480=4']],
    ['6/8', 'quarter over the beat', 480, 480, ['480+240=8', '720+240=8']],
    ['6/8', 'half from beat 1 does not end on a beat', 0, 960, ['0+720=4.', '720+240=8']],
    ['6/8', 'dotted quarter from the second eighth', 240, 720, ['240+480=4', '720+240=8']],
    ['9/8', 'dotted half from beat 2 to the end', 720, 1440, ['720+1440=2.']],
    ['9/8', 'dotted half from beat 1', 0, 1440, ['0+1440=2.']],
    ['9/8', 'over a beat from inside a beat', 480, 480, ['480+240=8', '720+240=8']],
    ['12/8', 'dotted half from beat 1', 0, 1440, ['0+1440=2.']],
    ['12/8', 'dotted half from beat 3', 1440, 1440, ['1440+1440=2.']],
    ['12/8', 'quarter over the middle', 1200, 480, ['1200+240=8', '1440+240=8']],
    ['5/8', 'quarter from the second eighth', 240, 480, ['240+480=4']],
    ['5/8', 'half from the start', 0, 960, ['0+960=2']],
    ['5/8', 'dotted quarter that ends the bar', 480, 720, ['480+720=4.']],
    ['7/8', 'quarter from the start', 0, 480, ['0+480=4']],
    ['7/8', 'dotted quarter from the fifth eighth', 960, 720, ['960+720=4.']],
  ])('%s: %s (%i, %i)', (signature, _why, tick, duration, expected) => {
    const result = write(signature, [[tick, duration]]);
    expect(written(result)).toEqual(expected);
    expectWholeNotes(result, [[tick, duration]]);
    expect(result.rounded).toBe(false);
  });

  test('a chord is cut and tied as a whole', () => {
    const inputs: Input[] = [[720, 480, 64], [720, 480, 60]];
    const result = write('4/4', inputs);
    expect(result.voices).toHaveLength(1);
    expect(sounding(result).map(text)).toEqual(['720+240=8', '960+240=8']);
    expectWholeNotes(result, inputs);
  });
});

describe('chords, rests and the silent bar', () => {
  test('"Notes of one hand with the same start and the same length are one chord", lowest first', () => {
    const result = write('4/4', [[0, 1920, 67], [0, 1920, 60], [0, 1920, 64]]);
    expect(result.voices).toHaveLength(1);
    expect(result.voices[0]).toHaveLength(1);
    expect(result.voices[0]![0]!.notes.map((n) => n.midi)).toEqual([60, 64, 67]);
    expect(result.voices[0]![0]!.stem).toBeNull();
    expect(result.voices[0]![0]!.wholeBar).toBe(false);
  });

  test.each(['4/4', '3/4', '2/4', '6/8', '9/8', '12/8', '5/8', '7/8', '2/2'])(
    '"A hand that is silent for a bar has the rest of a whole bar": %s',
    (signature) => {
      expect(writeBar([], ts(signature))).toEqual({
        voices: [[{
          tick: 0, ticks: barTicks(ts(signature)), value: 1, dotted: false, tuplet: null,
          notes: [], stem: null, beam: null, wholeBar: true,
        }]],
        rounded: false,
      });
    },
  );

  test.each<[string, Input[], string[]]>([
    ['4/4', [[0, 960]], ['960+960=2']],
    ['4/4', [[960, 960]], ['0+960=2']],
    ['4/4', [[0, 1440]], ['1440+480=4']],
    ['4/4', [[480, 480]], ['0+480=4', '960+960=2']],
    ['3/4', [[0, 960]], ['960+480=4']],
    ['6/8', [[0, 720]], ['720+720=4.']],
  ])('%s with notes %j has these rests', (signature, inputs, expected) => {
    const result = write(signature, inputs);
    // A dotted rest for a whole beat of 6/8 is the only dotted one expected here.
    expect(rests(result).map(text)).toEqual(expected);
    expect(rests(result).every((rest) => !rest.wholeBar)).toBe(true);
  });

  test('"Rests stand only where the whole hand is silent": no rest while another note sounds', () => {
    const result = write('4/4', [[0, 1920, 48], [480, 480, 72]]);
    expect(rests(result)).toEqual([]);
  });

  test('in two voices the rest is where both are silent, and it is in the first voice', () => {
    const result = write('4/4', [[0, 960, 48], [0, 480, 72]]);
    expect(result.voices).toHaveLength(2);
    expect(rests(result).map(text)).toEqual(['960+960=2']);
    expect(result.voices[1]!.every((item) => item.notes.length > 0)).toBe(true);
    const first = result.voices[0]!.map((item) => item.tick);
    expect(first).toEqual([...first].sort((a, b) => a - b));
  });
});

describe('groups of 3, 5, 6 and 7', () => {
  const equal = (count: number, length: number, from = 0): Input[] =>
    Array.from({ length: count }, (_, i) => [from + i * length, length]);
  const shape = (item: Item) => ({ tick: item.tick, ticks: item.ticks, value: item.value, dotted: item.dotted, tuplet: item.tuplet });
  const group = (count: number, length: number, value: number, from = 0) =>
    Array.from({ length: count }, (_, i) => ({
      tick: from + i * length, ticks: length, value, dotted: false,
      tuplet: { count, tick: from, ticks: count * length },
    }));

  test.each<[string, string, number, number, number, number]>([
    ['a beat in 3', '4/4', 3, 160, 8, 0],
    ['beat 3 in 3', '4/4', 3, 160, 8, 960],
    ['a beat in 5', '4/4', 5, 96, 16, 0],
    ['two beats in 3 (quarter triplets)', '4/4', 3, 320, 4, 0],
    ['the second half in 3', '4/4', 3, 320, 4, 960],
    ['two beats of 2/4 in 3', '2/4', 3, 320, 4, 0],
  ])('%s', (_name, signature, count, length, value, from) => {
    const inputs = equal(count, length, from);
    const result = write(signature, inputs);
    expect(sounding(result).map(shape)).toEqual(group(count, length, value, from));
    expectWholeNotes(result, inputs);
    expect(result.rounded).toBe(false);
  });

  test('six equal notes are two groups of 3, unless a note goes over the middle of the beat', () => {
    const counts = (inputs: Parameters<typeof write>[1]) => sounding(write('4/4', inputs)).map(({ tuplet }) => tuplet?.count);
    expect(counts(equal(6, 80, 0))).toEqual([3, 3, 3, 3, 3, 3]);
    const over = [[0, 80], [80, 240], [320, 80], [400, 80]] as Parameters<typeof write>[1];
    expect(counts(over)).toEqual([6, 6, 6, 6]);
  });

  test.each([['4/4'], ['6/8']])('half a beat of 4/4 or an eighth of 6/8 in 3: %s', (signature) => {
    const inputs: Input[] = [...equal(3, 80), [240, 240]];
    const result = write(signature, inputs);
    expect(sounding(result).slice(0, 3).map(shape)).toEqual(group(3, 80, 16));
    expect(sounding(result)[3]!.tuplet).toBeNull();
    expect(result.rounded).toBe(false);
  });

  test('a beat in 7 (ticks are whole numbers, so the stored sevenths are 68 or 69 long)', () => {
    const at = (i: number) => Math.round((i * 480) / 7);
    const inputs: Input[] = Array.from({ length: 7 }, (_, i) => [at(i), at(i + 1) - at(i)]);
    const result = write('4/4', inputs);
    const parts = sounding(result);
    expect(parts).toHaveLength(7);
    for (const part of parts) {
      expect(part.tuplet).toEqual({ count: 7, tick: 0, ticks: 480 });
      expect(part.value).toBe(16);
    }
  });

  test('a long and a short note in a triplet', () => {
    const result = write('4/4', [[0, 320], [320, 160]]);
    const tuplet = { count: 3, tick: 0, ticks: 480 };
    expect(sounding(result).map(shape)).toEqual([
      { tick: 0, ticks: 320, value: 4, dotted: false, tuplet },
      { tick: 320, ticks: 160, value: 8, dotted: false, tuplet },
    ]);
    expect(result.rounded).toBe(false);
  });

  test('a rest inside a triplet belongs to the group', () => {
    const result = write('4/4', [[0, 160], [320, 160]]);
    expect(rests(result)[0]!).toMatchObject({ tick: 160, ticks: 160, value: 8, tuplet: { count: 3, tick: 0, ticks: 480 } });
    expect(result.rounded).toBe(false);
  });

  test('with three beats there is no group over two beats: thirds of two beats become beat triplets', () => {
    const inputs = equal(3, 320);
    const result = write('3/4', inputs);
    expect(sounding(result).every((item) => item.tuplet?.ticks === 480)).toBe(true);
    expectWholeNotes(result, inputs);
    expect(result.rounded).toBe(false);
  });

  test('"In 6/8, 9/8 and 12/8, a beat is three eighths": no group number for them', () => {
    const result = write('6/8', equal(3, 240));
    expect(sounding(result).map((item) => item.tuplet)).toEqual([null, null, null]);
  });
});

describe('two voices', () => {
  test('"the upper one with stems up, the lower one with stems down"', () => {
    const inputs: Input[] = [[0, 1920, 48], [0, 480, 72], [480, 480, 74], [960, 480, 76], [1440, 480, 77]];
    const result = write('4/4', inputs);
    expect(result.voices).toHaveLength(2);
    const [upper, lower] = result.voices;
    expect(upper!.map((item) => [item.notes.map((n) => n.midi), item.stem])).toEqual(
      [72, 74, 76, 77].map((midi) => [[midi], 'up']),
    );
    expect(lower!.map((item) => [item.notes.map((n) => n.midi), item.stem])).toEqual([[[48], 'down']]);
    expectWholeNotes(result, inputs);
  });

  test('different starts make two voices', () => {
    const inputs: Input[] = [[0, 1920, 72], [480, 1440, 48]];
    const result = write('4/4', inputs);
    expect(result.voices).toHaveLength(2);
    expect(partsOf(result, 'n0').every((item) => result.voices[0]!.includes(item))).toBe(true);
    expectWholeNotes(result, inputs);
  });

  test('"stem: set only where two voices sound together"', () => {
    const result = write('4/4', [[0, 480, 48], [0, 960, 72], [960, 960, 74]]);
    expect(partsOf(result, 'n2').map((item) => item.stem)).toEqual([null]);
  });

  test('notes one after another stay in one voice', () => {
    expect(write('4/4', [[0, 480], [480, 960], [1440, 240]]).voices).toHaveLength(1);
  });

  test.each<[string, Input[]]>([
    ['three lengths from one start', [[0, 1920, 48], [0, 960, 60], [0, 480, 72]]],
    ['three starts, one end', [[0, 1920, 48], [480, 1440, 60], [960, 960, 72]]],
    ['a chain of overlaps', [[0, 720, 48], [480, 720, 60], [960, 720, 72], [240, 1440, 55]]],
  ])('"When two voices aren\'t enough ... No note loses or gains any length": %s', (_name, inputs) => {
    const result = write('4/4', inputs);
    expect(result.voices).toHaveLength(2);
    expectWholeNotes(result, inputs);
    expect(rests(result).every((rest) => result.voices[0]!.includes(rest))).toBe(true);
    for (const voice of result.voices) {
      const sorted = [...voice].sort((a, b) => a.tick - b.tick);
      sorted.slice(1).forEach((item, i) => expect(item.tick).toBeGreaterThanOrEqual(sorted[i]!.tick + sorted[i]!.ticks));
    }
    expect(result.rounded).toBe(false);
  });

  test('the order of the stored notes does not matter', () => {
    const notes = notesOf([[0, 1920, 48], [0, 960, 60], [0, 480, 72]]);
    expect(writeBar([...notes].reverse(), ts('4/4'))).toEqual(writeBar(notes, ts('4/4')));
  });
});

describe('beams', () => {
  /** Notes of one length, one after another; returns which of them share a beam, as letters ("-" for none). */
  const beams = (signature: string, lengths: number[]) => {
    let tick = 0;
    const inputs: Input[] = lengths.map((length) => {
      const input: Input = [tick, length];
      tick += length;
      return input;
    });
    const seen: number[] = [];
    return sounding(write(signature, inputs))
      .map(({ beam }) => {
        if (beam === null) return '-';
        if (!seen.includes(beam)) seen.push(beam);
        return 'abcdefghij'[seen.indexOf(beam)];
      })
      .join('');
  };
  const times = (count: number, length: number): number[] => Array(count).fill(length);

  test.each<[string, string, number[], string]>([
    ['eighths of 4/4: one beam for each half bar', '4/4', times(8, 240), 'aaaabbbb'],
    ['eighths of 2/4: one beam', '2/4', times(4, 240), 'aaaa'],
    ['eighths of 3/4: one beam', '3/4', times(6, 240), 'aaaaaa'],
    ['sixteenths: within a beat', '4/4', times(8, 120), 'aaaabbbb'],
    ['mixed half bar: within a beat', '4/4', [240, 240, 120, 120, 120, 120], 'aabbbb'],
    ['6/8: three eighths to a beat', '6/8', times(6, 240), 'aaabbb'],
    ['12/8: three eighths to a beat', '12/8', times(12, 240), 'aaabbbcccddd'],
    ['triplet eighths', '4/4', times(6, 160), 'aaabbb'],
    ['quarters have none', '4/4', times(4, 480), '----'],
  ])('%s', (_name, signature, lengths, expected) => {
    expect(beams(signature, lengths)).toBe(expected);
  });
});

describe('"A rhythm that fits none of these is rounded in the picture"', () => {
  test.each<[string, Input[]]>([
    ['notes at 0 and 37', [[0, 480], [37, 480]]],
    ['one note at 37', [[37, 480]]],
    ['an odd length', [[0, 437]]],
  ])('%s', (_name, inputs) => {
    const notes = notesOf(inputs).map((note) => Object.freeze(note));
    const copy = JSON.stringify(notes);
    const result = writeBar(Object.freeze(notes), ts('4/4'));
    expect(result.rounded).toBe(true);
    for (const item of items(result)) {
      if (!item.tuplet && !item.wholeBar) expect(item.ticks).toBe((1920 / item.value) * (item.dotted ? 1.5 : 1));
    }
    // "The stored notes never change."
    expect(JSON.stringify(notes)).toBe(copy);
  });
});

test('property: 3000 random bars on a 60, 120 or 240 grid lose and gain nothing', () => {
  let seed = 20261229;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(random() * n);
  const signatures = ['4/4', '3/4', '2/4', '6/8', '9/8', '12/8', '5/8', '7/8', '2/2', '3/8', '5/4', '6/4', '7/4', '3/2', '1/4', '15/16'];
  const failures: string[] = [];

  for (let run = 0; run < 3000; run++) {
    const signature = signatures[below(signatures.length)]!;
    const length = barTicks(ts(signature));
    const grids = [60, 120, 240].filter((g) => length % g === 0);
    const grid = grids[below(grids.length)]!;
    const steps = length / grid;
    const notes = Array.from({ length: below(7) }, (_, i) => {
      const start = below(steps);
      return { id: `n${i}`, tick: start * grid, durationTicks: (1 + below(steps - start)) * grid, midi: 40 + i * 5 };
    });
    const problems: string[] = [];
    try {
      const result = writeBar(notes, ts(signature));
      if (result.rounded) problems.push('rounded');
      for (const note of notes) problems.push(...noteProblems(result, note));
      for (const voice of result.voices) {
        const sorted = [...voice].sort((a, b) => a.tick - b.tick);
        sorted.slice(1).forEach((item, i) => {
          if (item.tick < sorted[i]!.tick + sorted[i]!.ticks) problems.push(`overlap in a voice at ${item.tick}`);
        });
      }
      // Rests cover exactly the time in which no note sounds, and each moment once.
      const silent = Array.from({ length: length / 60 }, (_, i) =>
        notes.some((n) => n.tick <= i * 60 && i * 60 < n.tick + n.durationTicks) ? 0 : 1,
      );
      const covered = silent.map(() => 0);
      for (const rest of rests(result)) {
        for (let at = rest.tick; at < rest.tick + rest.ticks; at += 60) covered[at / 60] = (covered[at / 60] ?? 99) + 1;
      }
      if (covered.join('') !== silent.join('')) problems.push(`rests: ${rests(result).map(text).join(' ')}`);
      for (const item of items(result)) {
        if (!item.tuplet && !item.wholeBar && item.ticks !== (1920 / item.value) * (item.dotted ? 1.5 : 1)) {
          problems.push(`value of ${text(item)}`);
        }
      }
    } catch (error) {
      problems.push(String(error));
    }
    if (problems.length > 0) {
      const input = notes.map((n) => `${n.tick}+${n.durationTicks}`).join(' ');
      failures.push(`${signature} [${input}]: ${problems.join('; ')}`);
    }
  }

  expect({ count: failures.length, first: failures.slice(0, 5) }).toEqual({ count: 0, first: [] });
});
