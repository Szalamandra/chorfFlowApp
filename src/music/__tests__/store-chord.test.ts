import { formatChord, parseChord } from '@/music/chord';
import { createTransposer, pitchOf, storeChord } from '@/music/transpose';
import { lineFromMarkup, lyricsSample } from '@/song/samples';
import type { Chord, SongDoc } from '@/song/schema';

const song = (key: string | undefined, markup = ''): SongDoc => ({
  ...lyricsSample,
  meta: { ...lyricsSample.meta, key },
  sections: [{ id: 's1', label: '', blocks: [lineFromMarkup('l1', markup)] }],
});
const chord = (name: string): Chord => parseChord(name) as Chord;
const pitches = (c: Chord) => ('text' in c ? c : [pitchOf(c.root), c.suffix, c.bass === undefined ? null : pitchOf(c.bass)]);

const NOTES = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const ENTERED = NOTES.flatMap((note, i) => [note, `${note}m7`, `${note}/${NOTES[(i + 5) % NOTES.length]}`]).map(chord);
const SHIFTS = Array.from({ length: 25 }, (_, i) => i - 12);
const SONGS: [string, SongDoc][] = [
  ['key Am', lyricsSample],
  ['key F', song('F', '[Bb]la')],
  ['key C#m', song('C#m', '[G#]lá')],
  ['no key, flats', song(undefined, '[Eb]ő[Ab]ű')],
  ['no key, no chords', song(undefined)],
];

describe('Chords entered in another key', () => {
  test.each(SONGS)('%s: the viewer shows the entered pitches at every shift', (_, doc) => {
    for (const shift of SHIFTS) {
      for (const entered of ENTERED) {
        const shown = createTransposer(doc, shift).chord(storeChord(doc, entered, shift));
        expect([shift, formatChord(entered), pitches(shown)]).toEqual([shift, formatChord(entered), pitches(entered)]);
      }
    }
  });

  test.each([0, 12, -12])('shift %i stores exactly as entered', (shift) => {
    for (const [, doc] of SONGS) for (const entered of ENTERED) expect(storeChord(doc, entered, shift)).toEqual(entered);
  });

  test('text chords are stored as entered', () => {
    for (const shift of SHIFTS) expect(storeChord(lyricsSample, { text: 'N.C.' }, shift)).toEqual({ text: 'N.C.' });
  });

  test.each([
    ['flat key F', song('F'), 'G#m', 2, 'Gbm'],
    ['sharp key G', song('G'), 'Ab', 2, 'F#'],
    ['bass follows the key too', song('F'), 'G#/C', 2, 'Gb/Bb'],
    ['the song key beats its chords', song('G', '[Eb][Ab]'), 'C', 2, 'A#'],
    ['A minor: what the song uses most', song('Am', '[Eb]'), 'C', 2, 'Bb'],
    ['C major: what the song uses most', song('C', '[F#]'), 'C', 2, 'A#'],
    ['no key, flats used', song(undefined, '[Db]'), 'C', 2, 'Bb'],
    ['no key, a tie: sharps win', song(undefined, '[Db][F#]'), 'C', 2, 'A#'],
    ['negative shift', song(undefined), 'B', -2, 'C#'],
  ])('%s', (_, doc, entered, shift, stored) => {
    expect(formatChord(storeChord(doc, chord(entered), shift))).toBe(stored);
  });
});
