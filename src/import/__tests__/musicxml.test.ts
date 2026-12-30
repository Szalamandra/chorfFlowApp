// Written from "Music files" in PLAN.md, not from the code. All music here is invented.
import { strToU8, zipSync } from 'fflate';

import { openMusicFile } from '@/import/open-file';
import { FileProblem } from '@/import/score';
import { detailsFrom } from '@/import/to-song';
import { readDetails } from '@/song/details';

// 4 divisions to a quarter note, so one division is 120 ticks.
const pitch = (name: string) => {
  const [, step, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  return `<pitch><step>${step}</step>${sign ? `<alter>${sign === '#' ? 1 : -1}</alter>` : ''}<octave>${octave}</octave></pitch>`;
};
const n = (name: string, duration = 4, extra = '', before = '') => `<note>${before}${pitch(name)}<duration>${duration}</duration>${extra}</note>`;
const chord = (name: string, duration = 4) => n(name, duration, '', '<chord/>');
const rest = (duration = 4) => `<note><rest/><duration>${duration}</duration></note>`;
const move = (tag: 'backup' | 'forward', duration: number) => `<${tag}><duration>${duration}</duration></${tag}>`;
const attributes = (inner: string) => `<attributes>${inner}</attributes>`;
const time = (beats: number, unit = 4) => `<time><beats>${beats}</beats><beat-type>${unit}</beat-type></time>`;
const start = attributes(`<divisions>4</divisions>${time(4)}`);
const direction = (inner: string, sound = '') => `<direction><direction-type>${inner}</direction-type>${sound}</direction>`;
const barline = (location: 'left' | 'right', inner: string) => `<barline location="${location}">${inner}</barline>`;
const four = (name: string) => n(name, 16);

type Part = { name?: string; bars: string[] };
const xml = (parts: Part[], head = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">${head}<part-list>` +
  parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name ?? 'Piano'}</part-name></score-part>`).join('') +
  '</part-list>' +
  parts.map((p, i) => `<part id="P${i + 1}">${p.bars.map((bar, m) => `<measure number="${m + 1}">${bar}</measure>`).join('')}</part>`).join('') +
  '</score-partwise>';

const open = (text: string | Uint8Array) => openMusicFile(typeof text === 'string' ? strToU8(text) : text).score(null);
/** One part with the first bar starting in 4/4. */
const one = (...bars: string[]) => open(xml([{ bars: [start + bars[0], ...bars.slice(1)] }]));
const notesOf = (score: ReturnType<typeof open>, part = 0) =>
  [...score.parts[part]!.notes].sort((a, b) => a.start - b.start || a.midi - b.midi).map((x) => [x.start, x.end, x.midi]);
const meters = (score: ReturnType<typeof open>) => score.bars.map((b) => `${b.timeSignature.beats}/${b.timeSignature.unit}`);
const said = (score: ReturnType<typeof open>) => score.notes.join('\n');

describe('MusicXML notes', () => {
  test('a file with a written rhythm has no rounding', () => {
    expect(openMusicFile(strToU8(xml([{ bars: [start + four('C4')] }]))).rounding).toBeNull();
  });

  test('chords start together', () => {
    expect(notesOf(one(n('C4') + chord('E4') + chord('G4') + n('D4') + rest(8)))).toEqual([[0, 480, 60], [0, 480, 64], [0, 480, 67], [480, 960, 62]]);
  });

  test('two voices with backup and forward', () => {
    const score = one(n('E5', 16) + move('backup', 16) + move('forward', 4) + n('C4', 8) + rest(4));
    expect(notesOf(score)).toEqual([[0, 1920, 76], [480, 1440, 60]]);
  });

  test('triplets', () => {
    const score = open(xml([{ bars: [attributes(`<divisions>3</divisions>${time(4)}`) + n('C4', 1) + n('D4', 1) + n('E4', 1) + n('F4', 9)] }]));
    expect(notesOf(score)).toEqual([[0, 160, 60], [160, 320, 62], [320, 480, 64], [480, 1920, 65]]);
  });

  test('two staves are two parts of one instrument, the upper one first', () => {
    const staff = (number: number) => `<staff>${number}</staff>`;
    const bar = attributes(`<divisions>4</divisions>${time(4)}<staves>2</staves>`) + n('E5', 16, staff(1)) + move('backup', 16) + n('C3', 16, staff(2));
    const score = open(xml([{ bars: [bar] }]));
    expect(score.parts).toHaveLength(2);
    expect([notesOf(score, 0), notesOf(score, 1)]).toEqual([[[0, 1920, 76]], [[0, 1920, 48]]]);
    expect(score.parts[0]!.instrument).toBe(score.parts[1]!.instrument);
    expect(score.parts[0]!.id).not.toBe(score.parts[1]!.id);
  });

  test('ties over bars make one note', () => {
    const tie = (...types: string[]) => types.map((t) => `<tie type="${t}"/>`).join('');
    const score = one(rest(12) + n('G4', 4, tie('start')), n('G4', 16, tie('stop', 'start')), n('G4', 4, tie('stop')) + rest(12));
    expect(notesOf(score)).toEqual([[1440, 4320, 67]]);
  });

  test('transposing instruments sound as written for them', () => {
    const transposed = (inner: string) => notesOf(open(xml([{ bars: [attributes(`<divisions>4</divisions>${time(4)}<transpose>${inner}</transpose>`) + four('D4')] }])))[0]![2];
    expect(transposed('<diatonic>-1</diatonic><chromatic>-2</chromatic>')).toBe(60);
    expect(transposed('<diatonic>-5</diatonic><chromatic>-9</chromatic>')).toBe(53);
    expect(transposed('<chromatic>0</chromatic><octave-change>-1</octave-change>')).toBe(50);
  });
});

describe('MusicXML bars', () => {
  const firstNotes = (score: ReturnType<typeof open>) => notesOf(score).map((x) => x[2]);
  const forward = barline('left', '<repeat direction="forward"/>');
  const backward = barline('right', '<repeat direction="backward"/>');

  test('repeats are written out', () => {
    const score = one(four('C4'), forward + four('D4') + backward, four('E4'));
    expect(firstNotes(score)).toEqual([60, 62, 62, 64]);
    expect(score.bars).toHaveLength(4);
    expect(firstNotes(one(four('C4') + backward, four('D4')))).toEqual([60, 60, 62]);
  });

  test('endings are written out', () => {
    const ending = (location: 'left' | 'right', number: number, type: string, more = '') => barline(location, `<ending number="${number}" type="${type}"/>${more}`);
    const score = one(
      forward + four('C4'),
      ending('left', 1, 'start') + four('D4') + ending('right', 1, 'stop', '<repeat direction="backward"/>'),
      ending('left', 2, 'start') + four('E4') + ending('right', 2, 'discontinue'),
      four('F4'),
    );
    expect(firstNotes(score)).toEqual([60, 62, 60, 64, 65]);
  });

  test('jumps are not followed', () => {
    const score = one(four('C4') + direction('<segno/>', '<sound segno="s"/>'), four('D4') + direction('<words>D.C. al Fine</words>', '<sound dacapo="yes"/>'), four('E4') + direction('<words>D.S.</words>', '<sound dalsegno="s"/>'));
    expect(firstNotes(score)).toEqual([60, 62, 64]);
  });

  test('a short first bar is an upbeat, with a rest in front', () => {
    const score = one(n('G4'), four('C4'));
    expect(meters(score)).toEqual(['4/4', '4/4']);
    expect(notesOf(score)).toEqual([[1440, 1920, 67], [1920, 3840, 60]]);
  });

  test('two short bars in a row that fill one bar become one bar', () => {
    const score = one(four('C4'), n('D4', 8) + backward, n('E4', 8), four('F4'));
    // The repeat goes back to the start: C, D-half, C, D-half + E-half, F.
    const plain = one(four('C4'), n('D4', 8), n('E4', 8), four('F4'));
    expect(plain.bars).toHaveLength(3);
    expect(notesOf(plain)).toEqual([[0, 1920, 60], [1920, 2880, 62], [2880, 3840, 64], [3840, 5760, 65]]);
    expect(firstNotes(score)).toEqual([60, 62, 60, 62, 64, 65]);
  });

  test('any other short bar is filled up with a rest at its end', () => {
    const score = one(four('C4'), n('D4', 12), four('E4'));
    expect(meters(score)).toEqual(['4/4', '4/4', '4/4']);
    expect(notesOf(score)).toEqual([[0, 1920, 60], [1920, 3360, 62], [3840, 5760, 64]]);
  });

  test('a bar that is too long gets a longer time signature of its own', () => {
    const score = one(four('C4'), n('D4', 16) + n('E4', 4), four('F4'));
    expect(meters(score)).toEqual(['4/4', '5/4', '4/4']);
    expect(notesOf(score)[3]).toEqual([4320, 6240, 65]);
  });

  test('time signature changes', () => {
    const score = one(four('C4'), attributes(time(3)) + n('D4', 12), attributes(time(6, 8)) + n('E4', 12));
    expect(meters(score)).toEqual(['4/4', '3/4', '6/8']);
    expect(notesOf(score).map((x) => x[0])).toEqual([0, 1920, 3360]);
  });

  test('rehearsal marks name the bars', () => {
    const score = one(direction('<rehearsal>A</rehearsal>') + four('C4'), four('D4'), direction('<rehearsal>Közép</rehearsal>') + four('E4'));
    expect(score.bars.map((b) => b.label || null)).toEqual(['A', null, 'Közép']);
  });
});

describe('MusicXML details', () => {
  const head = '<work><work-title>Zöld ösvény</work-title></work><identification><creator type="composer">Kitalált Károly</creator></identification>';
  const bar = (key: string, extra = '') => attributes(`<divisions>4</divisions>${key}${time(4)}`) + extra + four('C4');

  test('title, composer, the first key and the first BPM', () => {
    const tempo = (bpm: number) => direction('<words></words>', `<sound tempo="${bpm}"/>`);
    const score = open(xml([{ bars: [bar('<key><fifths>0</fifths><mode>minor</mode></key>', tempo(92)), attributes('<key><fifths>2</fifths></key>') + tempo(130) + four('D4')] }], head));
    expect([score.title, score.composer, score.key, score.bpm]).toEqual(['Zöld ösvény', 'Kitalált Károly', 'Am', 92]);
    expect(said(score)).toMatch(/speed changes/i);
  });

  test('BPM is counted in quarter notes', () => {
    const metronome = direction('<metronome><beat-unit>half</beat-unit><per-minute>60</per-minute></metronome>');
    expect(one(metronome + four('C4')).bpm).toBe(120);
  });

  test.each([10, 1000])('a BPM of %i, outside 20 to 400, does not go into the details as it is', (tempo) => {
    const score = one(direction('<words></words>', `<sound tempo="${tempo}"/>`) + four('C4'));
    expect(readDetails(detailsFrom(score, 'piece.xml', 'english'), 'english')).not.toHaveProperty('problems');
  });

  test('a file without them', () => {
    const score = one(four('C4'));
    expect([score.title, score.composer, score.key, score.bpm]).toEqual([null, null, null, null]);
  });

  test('grace notes, percussion, words and chord names are left out and counted', () => {
    const grace = `<note><grace/>${pitch('B4')}</note>`;
    const harmony = '<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>';
    const hit = '<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>16</duration></note>';
    const score = open(xml([{ bars: [start + harmony + harmony + grace + grace + grace + n('C4', 16, '<lyric><text>la</text></lyric>')] }, { name: 'Drums', bars: [start + hit] }]));
    expect(score.parts).toHaveLength(1);
    expect(notesOf(score)).toEqual([[0, 1920, 60]]);
    expect(said(score)).toMatch(/3 grace notes/i);
    expect(said(score)).toMatch(/percussion|drum/i);
    expect(said(score)).toMatch(/words|lyric/i);
    expect(said(score)).toMatch(/2 chord/i);
  });
});

describe('MusicXML containers and encodings', () => {
  const text = xml([{ bars: [start + four('C4')] }], '<work><work-title>Árnyék</work-title></work>');
  const utf16 = (big: boolean) => {
    const source = '\ufeff' + text.replace('UTF-8', 'UTF-16');
    const bytes = new Uint8Array(source.length * 2);
    const view = new DataView(bytes.buffer);
    [...source].forEach((letter, i) => view.setUint16(i * 2, letter.charCodeAt(0), !big));
    return bytes;
  };
  const container = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="music/piece.xml"/></rootfiles></container>';

  test.each([
    ['UTF-8 with BOM', strToU8('\ufeff' + text)],
    ['UTF-16 little endian', utf16(false)],
    ['UTF-16 big endian', utf16(true)],
    ['compressed .mxl', zipSync({ 'META-INF/container.xml': strToU8(container), 'music/piece.xml': strToU8(text) })],
  ])('%s', (_, bytes) => {
    const score = open(bytes);
    expect(score.title).toBe('Árnyék');
    expect(notesOf(score)).toEqual([[0, 1920, 60]]);
  });
});

describe('refused files', () => {
  const good = xml([{ bars: [start + four('C4')] }]);
  const many = (count: number) => xml([{ bars: [start + four('C4'), ...Array<string>(count - 1).fill(rest(16))] }]);
  const refuse = (bytes: Uint8Array) => {
    let caught: unknown;
    try {
      openMusicFile(bytes).score(null);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(FileProblem);
    return (caught as Error).message;
  };

  test.each([
    ['empty', ''],
    ['text', 'just some words\nand more'],
    ['HTML', '<!DOCTYPE html><html><body><p>Hello</p></body></html>'],
    ['cut off', good.slice(0, good.length - 60)],
    ['no notes', xml([{ bars: [start + rest(16)] }])],
  ])('%s, with a reason', (_, text) => {
    expect(refuse(strToU8(text))).not.toBe('');
  });

  test('a PDF', () => {
    expect(refuse(strToU8('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF'))).toMatch(/PDF/);
  });

  test('a MuseScore file says how to export MusicXML', () => {
    expect(refuse(zipSync({ 'piece.mscx': strToU8('<museScore version="4.0"></museScore>') }))).toMatch(/MusicXML/);
  });

  test('over 10 MB', () => {
    const bytes = new Uint8Array(11 * 1024 * 1024).fill(32);
    bytes.set(strToU8(good));
    expect(refuse(bytes)).toMatch(/10 MB/);
  });

  test('more than 2,000 bars, but not 2,000', () => {
    expect(open(many(2000)).bars).toHaveLength(2000);
    expect(refuse(strToU8(many(2001)))).toMatch(/2,?000/);
  });
});
