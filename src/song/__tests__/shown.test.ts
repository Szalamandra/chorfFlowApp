// Written from "What a song shows", "Chords" and "Transpose" in PLAN.md.
import { DEFAULT_VIEW, type Instrument, type Layers } from '@/settings/prefs';
import { instrumentalSample, lineFromMarkup, lyricsSample } from '@/song/samples';
import type { Chord, LyricLine, SongDoc } from '@/song/schema';
import { shownItems, showSong, whyEmpty } from '@/song/shown';

const mark: LyricLine = {
  type: 'lyric',
  id: 'mark',
  text: '',
  chords: [{ id: 'mark-c1', at: 0, chord: { text: 'N.C.' } }],
};

const song: SongDoc = {
  ...lyricsSample,
  meta: { ...lyricsSample.meta, key: 'G', capo: 3 },
  sections: [
    { id: 'intro', label: 'Intro', blocks: [lineFromMarkup('only-chords', '[G][D/F#]'), mark] },
    {
      id: 'verse',
      label: '',
      blocks: [
        lineFromMarkup('both', '[G]zimo [Em]válu'),
        lineFromMarkup('words', 'pora kelu'),
        lineFromMarkup('empty', ''),
      ],
    },
    { id: 'named-empty', label: 'Bridge', blocks: [] },
    { id: 'unnamed-empty', label: '', blocks: [] },
    { id: 'unnamed-chords', label: '', blocks: [lineFromMarkup('tail', '[D]')] },
  ],
};

const view = (layers: Partial<Layers> = {}, transpose = 0, instrument: Instrument = 'guitar') => ({
  layers: { ...DEFAULT_VIEW.layers, ...layers },
  transpose,
  instrument,
});

const at = (position: number, name: string) => ({ at: position, name });
const line = (id: string, text: string, ...chords: { at: number; name: string }[]) => ({ id, text, chords });
const section = (id: string, label: string | null, ...lines: ReturnType<typeof line>[]) => ({ id, label, lines });

const INTRO = [line('only-chords', '', at(0, 'G'), at(0, 'D/F#')), line('mark', '', at(0, 'N.C.'))];
const VERSE = [line('both', 'zimo válu', at(0, 'G'), at(5, 'Em')), line('words', 'pora kelu'), line('empty', '')];
const TAIL = line('tail', '', at(0, 'D'));

describe('showSong: layers', () => {
  test('everything shown', () => {
    expect(showSong(song, view(), 'english').sections).toEqual([
      section('intro', 'Intro', ...INTRO),
      section('verse', null, ...VERSE),
      section('named-empty', 'Bridge'),
      section('unnamed-chords', null, TAIL),
    ]);
  });

  test('section labels off: a section with neither label nor lines is left out', () => {
    expect(showSong(song, view({ labels: false }), 'english').sections).toEqual([
      section('intro', null, ...INTRO),
      section('verse', null, ...VERSE),
      section('unnamed-chords', null, TAIL),
    ]);
  });

  test('chords hidden: chord-only lines are left out, the empty line stays', () => {
    expect(showSong(song, view({ chords: false }), 'english').sections).toEqual([
      section('intro', 'Intro'),
      section('verse', null, line('both', 'zimo válu'), line('words', 'pora kelu'), line('empty', '')),
      section('named-empty', 'Bridge'),
    ]);
  });

  test('lyrics hidden: text is empty and chordless lines are left out', () => {
    // The empty line is left out of the comparison: the rule only says that it stays when lyrics are shown.
    const sections = showSong(song, view({ lyrics: false }), 'english').sections.map((s) => ({
      ...s,
      lines: s.lines.filter((l) => l.id !== 'empty'),
    }));
    expect(sections).toEqual([
      section('intro', 'Intro', ...INTRO),
      section('verse', null, line('both', '', at(0, 'G'), at(5, 'Em'))),
      section('named-empty', 'Bridge'),
      section('unnamed-chords', null, TAIL),
    ]);
  });

  test('lyrics and chords hidden: no labels, and so no sections', () => {
    const sections = [{ ...song.sections[0]!, blocks: [mark] }, song.sections[2]!];
    expect(showSong({ ...song, sections }, view({ lyrics: false, chords: false }), 'english').sections).toEqual([]);  });

  test('a tab is shown on the Guitar side, and piano notes are not shown yet', () => {
    const tab = instrumentalSample.sections[0]?.blocks[0];
    const shown = (layers: Partial<Layers> = {}, instrument: Instrument = 'guitar') => showSong(instrumentalSample, view(layers, 0, instrument), 'english');
    const theme = { id: 's1', label: 'Theme', lines: [{ id: 's1-t', tab }] };
    expect(shown().sections).toEqual([theme]);
    expect(shown().chords.size).toBe(0);
    // "A section name is shown when lyrics or chords are shown, or when its section has a tab that is shown."
    expect(shown({ lyrics: false, chords: false }).sections).toEqual([theme]);
    expect(shown({ lyrics: false, chords: false, tabs: false }).sections).toEqual([]);
    expect(shown({ tabs: false }).sections).toEqual([{ ...theme, lines: [] }]);
    expect(shown({}, 'piano').sections).toEqual([{ ...theme, lines: [] }]);
  });

  test('the page says that tabs stay in their own key only when the chords have moved', () => {
    const moved = (transpose: number, layers: Partial<Layers> = {}, instrument: Instrument = 'guitar') =>
      showSong(instrumentalSample, view(layers, transpose, instrument), 'english').tabsInOwnKey;
    expect([moved(0), moved(2), moved(-1), moved(2, { tabs: false }), moved(2, {}, 'piano')]).toEqual([false, true, true, false, false]);
    expect(showSong(lyricsSample, view({}, 2), 'english').tabsInOwnKey).toBe(false);
  });

  test('an empty page says why', () => {
    const why = (song: SongDoc, layers: Partial<Layers> = {}, instrument: Instrument = 'guitar') =>
      whyEmpty(song, showSong(song, view(layers, 0, instrument), 'english'), view(layers, 0, instrument));
    expect(why(lyricsSample)).toBeNull();
    expect(why(instrumentalSample)).toBeNull();
    expect(why(instrumentalSample, {}, 'piano')).toMatch(/choose Guitar/);
    expect(why(instrumentalSample, { tabs: false })).toMatch(/hidden/);
    expect(why(lyricsSample, { lyrics: false, chords: false }, 'piano')).toMatch(/hidden/);
    expect(why({ ...lyricsSample, sections: [] })).toMatch(/no words/);
    expect(why({ ...instrumentalSample, sections: [] })).toMatch(/no notes/);
  });

  test('neighbouring lines of a typed tab stand together, and a line with a chord is not a tab', () => {
    const line = (id: string, text: string, chords: { at: number; name: string }[] = []) => ({ id, text, chords });
    const [e, b, g] = [line('1', 'e|--0--|'), line('2', 'B|--1--|'), line('4', 'G|--2--|')];
    const [words, chorded] = [line('3', 'words'), line('5', 'D|--2--|', [{ at: 0, name: 'Am' }])];
    expect(shownItems([e, b, words, g, chorded])).toEqual([
      { id: '1', kind: 'typed', lines: [e, b] },
      { id: '3', kind: 'words', line: words },
      { id: '4', kind: 'typed', lines: [g] },
      { id: '5', kind: 'words', line: chorded },
    ]);
  });
});

describe('showSong: transpose, capo and naming', () => {
  const names = (transpose: number, instrument: Instrument, naming: 'english' | 'hungarian' = 'english') =>
    showSong(song, view({}, transpose, instrument), naming).sections.flatMap((s) =>
      s.lines.flatMap((l) => ('tab' in l ? [] : l.chords).map((c) => c.name)),
    );

  // In order: G, D/F#, N.C., G, Em, D.
  test.each<[number, Instrument, string[]]>([
    [0, 'guitar', ['G', 'D/F#', 'N.C.', 'G', 'Em', 'D']],
    [2, 'guitar', ['A', 'E/G#', 'N.C.', 'A', 'F#m', 'E']],
    [12, 'guitar', ['G', 'D/F#', 'N.C.', 'G', 'Em', 'D']],
    [0, 'piano', ['Bb', 'F/A', 'N.C.', 'Bb', 'Gm', 'F']],
    [2, 'piano', ['C', 'G/B', 'N.C.', 'C', 'Am', 'G']],
  ])('transpose %i on the %s side', (transpose, instrument, expected) => {
    expect(names(transpose, instrument)).toEqual(expected);
  });

  test('Hungarian naming writes H for B and B for Bb', () => {
    expect(names(2, 'piano', 'hungarian')).toEqual(['C', 'G/H', 'N.C.', 'C', 'Am', 'G']);
    expect(names(0, 'piano', 'hungarian')).toEqual(['B', 'F/A', 'N.C.', 'B', 'Gm', 'F']);
  });

  test('chords lists each chord once by its shown name, without text marks', () => {
    const { chords } = showSong(song, view({}, 2), 'english');
    expect([...chords.keys()].sort()).toEqual(['A', 'E', 'E/G#', 'F#m']);
    expect(chords.get('A')).toEqual({ stored: { root: 'G', suffix: '' }, shown: { root: 'A', suffix: '' } });
    expect(chords.get('E/G#')).toEqual({
      stored: { root: 'D', suffix: '', bass: 'F#' },
      shown: { root: 'E', suffix: '', bass: 'G#' },
    });
  });

  test('in Hungarian naming the chord itself stays in English spelling', () => {
    const b7: Chord = { root: 'B', suffix: '7' };
    const doc: SongDoc = {
      ...song,
      sections: [{ id: 's', label: '', blocks: [{ ...mark, chords: [{ id: 'c', at: 0, chord: b7 }] }] }],
    };
    const { chords } = showSong(doc, view(), 'hungarian');
    expect([...chords.keys()]).toEqual(['H7']);
    expect(chords.get('H7')).toEqual({ stored: b7, shown: b7 });
  });

  test('the layers do not matter for chords', () => {
    for (const lyrics of [false, true])
      for (const chords of [false, true])
        for (const labels of [false, true]) {
          const shown = showSong(song, view({ lyrics, chords, labels }), 'english');
          expect([...shown.chords.keys()].sort()).toEqual(['D', 'D/F#', 'Em', 'G']);
        }
  });

  test('the input song is never changed', () => {
    const before = JSON.stringify(song);
    showSong(song, view({ lyrics: false }, 5, 'piano'), 'hungarian');
    showSong(song, view({ chords: false, labels: false }, -3), 'english');
    expect(JSON.stringify(song)).toBe(before);
  });
});
