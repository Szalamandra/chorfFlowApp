// Two original songs, written for ChordFlow. They cover accents, long lines and tight chords.
import { parseChord } from '@/music/chord';
import { countLetters } from '@/music/graphemes';

import { SCHEMA_VERSION, type LyricLine, type SongDoc } from './schema';

/** Reads a line with inline chords, such as "[Am]Hello [F]world". */
export function lineFromMarkup(id: string, markup: string): LyricLine {
  let text = '';
  const chords: LyricLine['chords'] = [];
  for (const part of markup.normalize('NFC').split(/(\[[^\]]+\])/)) {
    const name = /^\[(.+)\]$/.exec(part)?.[1];
    const chord = name === undefined ? null : parseChord(name);
    if (chord) chords.push({ id: `${id}-c${chords.length + 1}`, at: countLetters(text), chord });
    else text += part;
  }
  return { type: 'lyric', id, text, chords };
}

const lyricSections = (sections: [label: string, lines: string[]][]): SongDoc['sections'] =>
  sections.map(([label, lines], s) => ({
    id: `s${s + 1}`,
    label,
    blocks: lines.map((line, l) => lineFromMarkup(`s${s + 1}-l${l + 1}`, line)),
  }));

export const lyricsSample: SongDoc = {
  schemaVersion: SCHEMA_VERSION,
  id: '00000000-0000-4000-8000-000000000001',
  meta: {
    title: 'Őszi fény',
    artist: 'ChordFlow sample',
    kind: 'lyrics',
    key: 'Am',
    bpm: 84,
    timeSignature: { beats: 4, unit: 4 },
    capo: 0,
    links: [],
    notes: '',
  },
  sections: lyricSections([
    ['Intro', ['[Am][F][C][G/B]']],
    [
      'Verse 1',
      [
        '[Am]Őszi fény a há[F]zfalon, árnyék[C]ból szőtt csendes [G]dal,',
        '[Am]minden ajtó résny[F]ire nyílt, s az út[C]on hosszú por sz[G]alad.',
        'Üvegcs[Dm7]engés, téli [F]kert, egy [C]régi hang visszat[G]alál',
      ],
    ],
    [
      'Chorus',
      [
        '[F]Fényből [G]fénybe [Em]lépünk [Am]át, s a [F]tűnő [G]éjben [C]zeng tov[C/E]ább',
        '[C]And the mor[Cmaj7]ning keeps the [F#m7b5]mel[B7]o[Em]dy we lost',
      ],
    ],
    ['Outro', ['Halkan elcsendes[F]ül[G][C]']],
  ]),
};

const EIGHTH = 240;

export const instrumentalSample: SongDoc = {
  schemaVersion: SCHEMA_VERSION,
  id: '00000000-0000-4000-8000-000000000002',
  meta: {
    title: 'Quiet steps',
    artist: 'ChordFlow sample',
    kind: 'instrumental',
    key: 'Em',
    bpm: 96,
    timeSignature: { beats: 4, unit: 4 },
    capo: 0,
    links: [],
    notes: '',
  },
  sections: [
    {
      id: 's1',
      label: 'Theme',
      blocks: [
        {
          type: 'tab',
          id: 's1-t',
          timeSignature: { beats: 4, unit: 4 },
          tuning: [64, 59, 55, 50, 45, 40],
          measures: [
            [[6, 0], [4, 2], [3, 0], [2, 0], [1, 0], [2, 0], [3, 0], [4, 2]],
            [[5, 3], [4, 2], [3, 0], [2, 1], [1, 0], [2, 1], [3, 0], [4, 2]],
          ].map((notes, m) => ({
            id: `s1-t-m${m + 1}`,
            notes: notes.map(([string = 1, fret = 0], n) => ({
              id: `s1-t-m${m + 1}-n${n + 1}`,
              tick: n * EIGHTH,
              durationTicks: EIGHTH,
              string,
              fret,
            })),
          })),
        },
        {
          type: 'piano',
          id: 's1-p',
          timeSignature: { beats: 4, unit: 4 },
          measures: [
            {
              id: 's1-p-m1',
              notes: [
                { id: 's1-p-m1-n1', tick: 0, durationTicks: 1920, midi: 40, hand: 'L' },
                { id: 's1-p-m1-n2', tick: 0, durationTicks: 960, midi: 67, hand: 'R' },
                { id: 's1-p-m1-n3', tick: 960, durationTicks: 960, midi: 71, hand: 'R' },
              ],
            },
          ],
        },
      ],
    },
  ],
};
