// Written from "What a song shows", "Chords" (the capo) and "Transpose" in PLAN.md.
import { createTransposer } from '@/music/transpose';
import { DEFAULT_VIEW, songViewPrefsSchema, type Layers } from '@/settings/prefs';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import { SCHEMA_VERSION, type SongDoc } from '@/song/schema';
import { partsOf, shownShift, viewOf, viewsFor, withView, type Parts, type ViewName } from '@/song/view';

const BOOLS = [false, true];
const VIEWS: ViewName[] = ['lyrics', 'chords', 'diagrams', 'notes'];
const HAS: Parts[] = BOOLS.flatMap((tabs) => BOOLS.map((piano) => ({ tabs, piano })));
const BOTH: Parts = { tabs: true, piano: true };

// "Lyrics shows only the lyrics. Chords shows lyrics, chords, tabs and piano notes. Diagrams shows the same with
// chord diagrams. Notes shows only the tabs and piano notes, and is offered for a song that has any."
const PARTS: Record<ViewName, { lyrics: boolean; chords: boolean; tabs: boolean; piano: boolean; diagrams: boolean }> = {
  lyrics: { lyrics: true, chords: false, tabs: false, piano: false, diagrams: false },
  chords: { lyrics: true, chords: true, tabs: true, piano: true, diagrams: false },
  diagrams: { lyrics: true, chords: true, tabs: true, piano: true, diagrams: true },
  notes: { lyrics: false, chords: false, tabs: true, piano: true, diagrams: false },
};

function allLayers(): Layers[] {
  const result: Layers[] = [];
  for (const details of BOOLS)
    for (const labels of BOOLS)
      for (const lyrics of BOOLS)
        for (const chords of BOOLS)
          for (const tabs of BOOLS)
            for (const piano of BOOLS)
              for (const diagrams of BOOLS) result.push({ details, labels, lyrics, chords, tabs, piano, diagrams });
  return result;
}

function expectedView(layers: Layers, has: Parts): ViewName | null {
  const found = VIEWS.find(
    (view) =>
      (view !== 'notes' || has.tabs || has.piano) &&
      (!has.tabs || PARTS[view].tabs === layers.tabs) &&
      (!has.piano || PARTS[view].piano === layers.piano) &&
      PARTS[view].lyrics === layers.lyrics &&
      PARTS[view].chords === layers.chords &&
      PARTS[view].diagrams === layers.diagrams,
  );
  return found ?? null;
}

describe('views', () => {
  test('viewOf names the matching view, whatever details and labels are, or none', () => {
    for (const layers of allLayers()) for (const has of HAS) expect({ layers, has, view: viewOf(layers, has) }).toEqual({ layers, has, view: expectedView(layers, has) });
  });

  test('"Notes" is offered for a song that has a tab or piano notes', () => {
    expect(HAS.map((has) => viewsFor(has).includes('notes'))).toEqual([false, true, true, true]);
    expect(partsOf(lyricsSample)).toEqual({ tabs: false, piano: false });
    expect(partsOf(instrumentalSample)).toEqual(BOTH);
  });

  test('"Choosing a view leaves song details and section labels as they are"', () => {
    for (const layers of allLayers()) {
      for (const view of VIEWS) {
        const before = { ...layers };
        const after = withView(layers, view);
        expect(after).toEqual({ details: before.details, labels: before.labels, ...PARTS[view] });
        expect(viewOf(after, BOTH)).toBe(view);
        expect(layers).toEqual(before);
      }
    }
  });
});

describe('view settings', () => {
  const layers: Layers = { details: true, labels: true, lyrics: true, chords: true, tabs: true, piano: true, diagrams: false };
  const practice = { fontSize: 26, seconds: null, timing: null, follow: true, pace: 1, repeats: null, sound: true, click: false };
  const defaults = { transpose: 0, fontSize: 20, instrument: 'guitar', layers, inversions: { guitar: {}, piano: {}, inNames: false, close: false }, notation: { sheet: false, names: false }, practice };

  test('a new song starts with Guitar and every layer on except the diagrams', () => {
    expect(songViewPrefsSchema.parse({})).toEqual(defaults);
    expect(DEFAULT_VIEW).toEqual(defaults);
    expect(viewOf(DEFAULT_VIEW.layers, BOTH)).toBe('chords');
  });

  test('an old stored value keeps its transpose and text size', () => {
    expect(songViewPrefsSchema.parse({ transpose: 2, fontSize: 24 })).toEqual({ ...defaults, transpose: 2, fontSize: 24 });
  });

  test('settings from before piano notes existed keep their layers, with piano notes on', () => {
    const old = { details: false, labels: true, lyrics: false, chords: true, tabs: false, diagrams: true };
    expect(songViewPrefsSchema.parse({ layers: old }).layers).toEqual({ ...old, piano: true });
  });

  test('one damaged layer falls back alone', () => {
    const stored = { details: false, labels: false, lyrics: false, chords: false, tabs: false, piano: false, diagrams: true };
    const keys = ['details', 'labels', 'lyrics', 'chords', 'tabs', 'piano', 'diagrams'] as const;
    for (const key of keys) {
      const parsed = songViewPrefsSchema.parse({
        transpose: 3,
        fontSize: 30,
        instrument: 'piano',
        layers: { ...stored, [key]: 'broken' },
      });
      expect(parsed).toEqual({
        transpose: 3,
        fontSize: 30,
        instrument: 'piano',
        layers: { ...stored, [key]: layers[key] },
        inversions: defaults.inversions,
        notation: defaults.notation,
        practice,
      });
    }
  });

  test('a damaged layers value falls back without losing the other settings', () => {
    for (const damaged of ['broken', 7, null, true]) {
      expect(songViewPrefsSchema.parse({ transpose: -2, fontSize: 18, instrument: 'piano', layers: damaged })).toEqual({
        transpose: -2,
        fontSize: 18,
        instrument: 'piano',
        layers,
        inversions: defaults.inversions,
        notation: defaults.notation,
        practice,
      });
    }
  });

  test('damaged practice settings fall back one by one', () => {
    expect(songViewPrefsSchema.parse({ practice: { fontSize: 34, seconds: 'broken' } }).practice).toEqual({ ...practice, fontSize: 34 });
    expect(songViewPrefsSchema.parse({ practice: { fontSize: 0, seconds: 210 } }).practice).toEqual({ ...practice, seconds: 210 });
    const timing = { taps: [{ at: 1, line: 'a', chord: 'c' }, { at: 2.5, chord: 'd' }], end: 4, skipped: ['b'] };
    expect(songViewPrefsSchema.parse({ practice: { ...practice, timing, follow: false, pace: 1.25, repeats: false } }).practice).toEqual({ ...practice, timing, follow: false, pace: 1.25, repeats: false });
    // Times that run backwards, or without any line, would play nonsense.
    for (const damaged of [{ ...timing, end: 2 }, { ...timing, taps: timing.taps.toReversed() }, { ...timing, taps: [] }, { ...timing, taps: [{ at: 1, chord: 'd' }] }, 'broken'])
      expect(songViewPrefsSchema.parse({ practice: { seconds: 210, timing: damaged, pace: 0, follow: 'x', repeats: 'x' } }).practice).toEqual({ ...practice, seconds: 210 });
    expect(songViewPrefsSchema.parse({ fontSize: 24, practice: 7 })).toEqual({ ...defaults, fontSize: 24 });
  });
});

describe('shownShift', () => {
  const pitchClass = (value: number) => ((value % 12) + 12) % 12;

  test('"On the Guitar side, chords and key are moved by the chosen transpose"', () => {
    for (let capo = 0; capo <= 11; capo += 1) {
      for (let transpose = -11; transpose <= 11; transpose += 1) {
        expect(shownShift(capo, { transpose, instrument: 'guitar' })).toBe(transpose);
      }
    }
  });

  test('"On the Piano side, they are moved by the transpose plus the capo"', () => {
    expect(shownShift(0, { transpose: 0, instrument: 'piano' })).toBe(0);
    expect(shownShift(3, { transpose: 0, instrument: 'piano' })).toBe(3);
    expect(shownShift(3, { transpose: 2, instrument: 'piano' })).toBe(5);
    for (let capo = 0; capo <= 11; capo += 1) {
      for (let transpose = -11; transpose <= 11; transpose += 1) {
        const shift = shownShift(capo, { transpose, instrument: 'piano' });
        expect(pitchClass(shift)).toBe(pitchClass(transpose + capo));
      }
    }
  });
});

describe('a song in G with capo 3', () => {
  const song: SongDoc = {
    schemaVersion: SCHEMA_VERSION,
    id: '3f2b8c1e-5a4d-4e7b-9c2a-1d6f0b8e4a11',
    meta: {
      title: 'Capo test',
      kind: 'lyrics',
      key: 'G',
      timeSignature: { beats: 4, unit: 4 },
      capo: 3,
      links: [],
      notes: '',
    },
    sections: [
      {
        id: 's1',
        label: '',
        blocks: [
          {
            type: 'lyric',
            id: 'l1',
            text: 'Silent night',
            chords: [
              { id: 'c1', at: 0, chord: { root: 'G', suffix: '' } },
              { id: 'c2', at: 7, chord: { root: 'D', suffix: '' } },
            ],
          },
        ],
      },
    ],
  };
  const original = JSON.stringify(song);

  const cases = [
    { instrument: 'guitar', transpose: 0, key: 'G', g: 'G', d: 'D' },
    { instrument: 'piano', transpose: 0, key: 'Bb', g: 'Bb', d: 'F' },
    { instrument: 'guitar', transpose: 2, key: 'A', g: 'A', d: 'E' },
    { instrument: 'piano', transpose: 2, key: 'C', g: 'C', d: 'G' },
  ] as const;

  test('shows shapes on the Guitar side and sounding chords on the Piano side', () => {
    for (const item of cases) {
      const shift = shownShift(song.meta.capo, { transpose: item.transpose, instrument: item.instrument });
      const transposer = createTransposer(song, shift);
      expect(transposer.key).toBe(item.key);
      expect(transposer.chord({ root: 'G', suffix: '' })).toEqual({ root: item.g, suffix: '' });
      expect(transposer.chord({ root: 'D', suffix: '' })).toEqual({ root: item.d, suffix: '' });
    }
  });

  test('"The capo never changes them": the stored song is untouched', () => {
    for (const item of cases) {
      const shift = shownShift(song.meta.capo, { transpose: item.transpose, instrument: item.instrument });
      createTransposer(song, shift).chord({ root: 'G', suffix: '' });
      expect(JSON.stringify(song)).toBe(original);
    }
  });
});
