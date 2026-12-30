import { chordsOf } from '@/song/chords-of';
import type { Chord, PianoBlock, SongDoc } from '@/song/schema';

export type Accidentals = 'sharp' | 'flat';

const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** The names of the twelve pitches, from C upwards. */
export const NOTES = {
  sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
  flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
} as const;
// The usual name of each key, the one with fewer sharps or flats.
const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_KEYS = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm']);

const wrap = (value: number) => ((value % 12) + 12) % 12;

/** Describes a transposition in tones, the way musicians say it: 1 semitone is "+½ tone". */
export function formatTones(semitones: number): string {
  if (semitones === 0) return 'Original key';
  const whole = Math.floor(Math.abs(semitones) / 2);
  const half = semitones % 2 === 0 ? '' : '½';
  return `${semitones < 0 ? '−' : '+'}${whole || ''}${half} ${whole + (half ? 0.5 : 0) > 1 ? 'tones' : 'tone'}`;
}

/** The pitch of a note name, from 0 for C to 11 for B. */
export function pitchOf(note: string): number {
  const shift = note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0;
  return wrap((NATURAL[note[0] ?? ''] ?? 0) + shift);
}

export function transposeKey(key: string, semitones: number): string {
  if (wrap(semitones) === 0) return key;
  const minor = key.endsWith('m');
  const pitch = wrap(pitchOf(minor ? key.slice(0, -1) : key) + semitones);
  return (minor ? MINOR_KEYS : MAJOR_KEYS)[pitch] ?? key;
}

export function transposeChord(chord: Chord, semitones: number, accidentals: Accidentals): Chord {
  if ('text' in chord || wrap(semitones) === 0) return chord;
  const move = (note: string) => NOTES[accidentals][wrap(pitchOf(note) + semitones)] ?? note;
  return { ...chord, root: move(chord.root), ...(chord.bass ? { bass: move(chord.bass) } : {}) };
}

/** Decides between sharps and flats for a transposed song. */
export function chooseAccidentals(key: string | undefined, semitones: number, chords: readonly Chord[]): Accidentals {
  const newKey = key && transposeKey(key, semitones);
  if (newKey && newKey !== 'C' && newKey !== 'Am') return FLAT_KEYS.has(newKey) ? 'flat' : 'sharp';

  const notes = chords.flatMap((chord) => ('text' in chord ? [] : [chord.root, chord.bass ?? '']));
  const flats = notes.filter((note) => note.endsWith('b')).length;
  const sharps = notes.filter((note) => note.endsWith('#')).length;
  return flats > sharps ? 'flat' : 'sharp';
}

/** Moves a pitch. At the ends of what MIDI has, it is the same note in the nearest octave that exists. */
function transposeMidi(midi: number, semitones: number): number {
  const moved = midi + semitones;
  if (moved < 0) return wrap(moved);
  return moved > 127 ? moved - 12 * Math.ceil((moved - 127) / 12) : moved;
}

type Transposer = {
  key: string | undefined;
  chord: (chord: Chord) => Chord;
  midi: (midi: number) => number;
};

/** Shows a song in another key. The song itself never changes. */
export function createTransposer(song: SongDoc, semitones: number): Transposer {
  const accidentals = chooseAccidentals(song.meta.key, semitones, chordsOf(song));
  return {
    key: song.meta.key && transposeKey(song.meta.key, semitones),
    chord: (chord) => transposeChord(chord, semitones, accidentals),
    midi: (midi) => transposeMidi(midi, semitones),
  };
}

/** Piano notes as the song page shows them. They are stored as they sound, so the capo doesn't move them. */
export function movePiano(piano: PianoBlock, transpose: number): PianoBlock {
  if (transpose === 0) return piano;
  return { ...piano, measures: piano.measures.map((bar) => ({ ...bar, notes: bar.notes.map((note) => ({ ...note, midi: transposeMidi(note.midi, transpose) })) })) };
}

/** The key on the Piano side, if the song has one. */
export const pianoKey = ({ meta: { key, capo } }: SongDoc, transpose: number): string | undefined => key && transposeKey(key, transpose + capo);

/** Decides between sharps and flats for the piano notes of a song. The key of the Piano side has the capo in it. */
export const pianoAccidentals = (song: SongDoc, transpose: number): Accidentals => chooseAccidentals(song.meta.key, transpose + song.meta.capo, chordsOf(song));

/** Turns a chord entered in the key on the screen back into the song's own key. The opposite of `createTransposer`. */
export function storeChord(song: SongDoc, chord: Chord, semitones: number): Chord {
  return transposeChord(chord, -semitones, chooseAccidentals(song.meta.key, 0, chordsOf(song)));
}
