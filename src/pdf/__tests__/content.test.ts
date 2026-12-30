// Written from the "PDF" and "Songbook" sections of PLAN.md.
import { contentsFor, fileName, firstChoice, orderSongs, printedView, switchesFor, withContent, type PdfChoice, type PdfContent, type PdfView } from '@/pdf/content';
import { DEFAULT_VIEW, type Instrument, type Layers } from '@/settings/prefs';

const CONTENTS: PdfContent[] = ['screen', 'lyrics', 'chords', 'guitar', 'tab', 'piano', 'notes', 'full'];
const FOR: Partial<Record<PdfContent, Instrument>> = { guitar: 'guitar', tab: 'guitar', full: 'guitar', piano: 'piano', notes: 'piano' };
const INSTRUMENTS: Instrument[] = ['guitar', 'piano'];
const PLACES = ['top', 'last'] as const;

const view = (layers: Partial<Layers> = {}, instrument: Instrument = 'guitar', transpose = 0): PdfView => ({
  layers: { ...DEFAULT_VIEW.layers, ...layers },
  transpose,
  instrument,
  inversions: DEFAULT_VIEW.inversions,
  notation: DEFAULT_VIEW.notation,
});

const choice = (more: Partial<PdfChoice> = {}): PdfChoice => ({ content: 'screen', details: true, labels: true, tabs: true, piano: true, diagrams: 'off', notation: null, ...more });

const VIEWS: [string, Partial<Layers>][] = [
  ['the usual layers', {}],
  ['lyrics only', { chords: false }],
  ['chords only', { lyrics: false }],
  ['everything shown', { diagrams: true }],
  ['everything hidden', { details: false, labels: false, lyrics: false, chords: false }],
];

describe('printedView', () => {
  const cases = CONTENTS.flatMap((content) =>
    VIEWS.flatMap(([name, layers]) => INSTRUMENTS.map((instrument) => ({ content, name, layers, instrument }))),
  );

  test.each(cases)('$content of a $instrument song with $name', ({ content, layers, instrument }) => {
    const screen = view(layers, instrument, -4);
    const before = structuredClone(screen);

    expect(printedView(screen, choice({ content, details: false }))).toEqual({
      layers: {
        details: false,
        labels: true,
        lyrics: content === 'screen' ? screen.layers.lyrics : !['tab', 'notes'].includes(content),
        chords: content === 'screen' ? screen.layers.chords : !['lyrics', 'tab', 'notes'].includes(content),
        tabs: true,
        piano: true,
        diagrams: false,
      },
      transpose: -4,
      instrument: FOR[content] ?? instrument,
      inversions: screen.inversions,
      notation: screen.notation,
      ...(content === 'full' ? { everyPart: true } : {}),
    });
    expect(screen).toEqual(before);
  });

  const switches = [true, false].flatMap((details) =>
    [true, false].flatMap((labels) => (['off', 'top', 'last'] as const).map((diagrams) => ({ details, labels, diagrams }))),
  );

  test.each(switches)('the switches win over the song page: details $details, labels $labels, diagrams $diagrams', (chosen) => {
    const on = chosen.diagrams !== 'off';
    const screen = view({ details: !chosen.details, labels: !chosen.labels, diagrams: !on });

    expect(printedView(screen, choice(chosen)).layers).toMatchObject({ details: chosen.details, labels: chosen.labels, diagrams: on });
  });
});

describe('what is offered', () => {
  const both = { tabs: true, piano: true };

  test('"Guitar tab", "Piano notes" and "Full arrangement" need a song that has what they show, and no songbook', () => {
    const extra = (tabs: boolean, piano: boolean, single = true) =>
      contentsFor({ tabs, piano }, single ? view() : null).filter((content) => ['tab', 'notes', 'full'].includes(content));
    expect(extra(false, false)).toEqual([]);
    expect(extra(true, false)).toEqual(['tab']);
    expect(extra(false, true)).toEqual(['notes']);
    expect(extra(true, true)).toEqual(['tab', 'notes', 'full']);
    expect(extra(true, true, false)).toEqual([]);
    expect(contentsFor(both, view()).toSorted()).toEqual(CONTENTS.toSorted());
    // Without any words, a chart leaves "Lyrics" empty. A songbook has other songs too.
    expect(contentsFor({ tabs: false, piano: false, onlyCharts: true }, view())).not.toContain('lyrics');
    expect(contentsFor({ tabs: false, piano: false, onlyCharts: true }, null)).toContain('lyrics');
  });

  test('only switches that change something are offered', () => {
    for (const content of CONTENTS)
      for (const instrument of INSTRUMENTS) {
        const side = FOR[content] ?? instrument;
        const alone = content === 'tab' || content === 'notes';
        const expected = alone ? { tabs: false, piano: false } : content === 'full' ? both : { tabs: side === 'guitar', piano: side === 'piano' };
        expect({ content, instrument, ...switchesFor(both, content, view({}, instrument)) }).toEqual({ content, instrument, ...expected });
        expect(switchesFor({ tabs: false, piano: false }, content, view({}, instrument))).toEqual({ tabs: false, piano: false });
      }
    expect(switchesFor(both, 'chords', null)).toEqual(both);
    expect(switchesFor(both, 'guitar', null)).toEqual({ tabs: true, piano: false });
    expect(switchesFor(both, 'piano', null)).toEqual({ tabs: false, piano: true });
  });
});

describe('firstChoice', () => {
  test.each(PLACES)('starts with what the song page shows, diagrams off (remembered place: %s)', (place) => {
    const screen = view({ details: false, labels: true, lyrics: false }, 'piano', 2);

    expect(firstChoice(screen, place)).toEqual({ content: 'screen', details: false, labels: true, tabs: true, piano: true, diagrams: 'off', notation: screen.notation });
  });

  test.each(PLACES)('puts diagrams in the remembered place when the song page shows them: %s', (place) => {
    const screen = view({ details: true, labels: false, diagrams: true });

    expect(firstChoice(screen, place)).toEqual({ content: 'screen', details: true, labels: false, tabs: true, piano: true, diagrams: place, notation: screen.notation });
    expect(firstChoice(view({ tabs: false, piano: false }), place)).toMatchObject({ tabs: false, piano: false });
  });

  test.each(PLACES)('a songbook starts with details and labels on and diagrams off (remembered place: %s)', (place) => {
    expect(firstChoice(null, place)).toEqual({ content: 'screen', details: true, labels: true, tabs: true, piano: true, diagrams: 'off', notation: null });
  });
});

describe('withContent', () => {
  const sheets = (['guitar', 'piano'] as const).flatMap((content) => PLACES.map((place) => ({ content, place })));

  test.each(sheets)('choosing the $content sheet switches diagrams on, at the $place', ({ content, place }) => {
    const start = choice({ details: false, labels: false });
    const expected = { content, details: false, labels: false, tabs: true, piano: true, diagrams: place, notation: null };

    expect(withContent(start, content, view(), place)).toEqual(expected);
    expect(withContent(start, content, null, place)).toEqual(expected);
  });

  const unsheeted = (['lyrics', 'chords', 'tab', 'notes', 'full'] as const).flatMap((content) => PLACES.map((place) => ({ content, place })));

  test.each(unsheeted)('choosing $content switches diagrams off (they were at the $place)', ({ content, place }) => {
    const start = choice({ content: 'guitar', labels: false, diagrams: place });
    const screen = view({ diagrams: true });

    expect(withContent(start, content, screen, place)).toEqual({ content, details: true, labels: false, tabs: content !== 'lyrics', piano: content !== 'lyrics', diagrams: 'off', notation: null });
  });

  test.each(PLACES)('"As on screen" goes back to the song page choice of diagrams (place: %s)', (place) => {
    const sheet = choice({ content: 'piano', details: false, tabs: false, piano: false, diagrams: place });
    const lyrics = choice({ content: 'lyrics', labels: false });

    expect(withContent(sheet, 'screen', view(), place)).toEqual({ content: 'screen', details: false, labels: true, tabs: true, piano: true, diagrams: 'off', notation: null });
    expect(withContent(lyrics, 'screen', view({ diagrams: true, tabs: false }), place)).toEqual({
      content: 'screen',
      details: true,
      labels: false,
      tabs: false,
      piano: true,
      diagrams: place,
      notation: null,
    });
  });

  test('diagrams go on, off and back again', () => {
    const screen = view({ diagrams: true });
    let chosen = firstChoice(screen, 'last');
    const seen = [chosen.diagrams];
    for (const content of ['lyrics', 'guitar', 'chords', 'screen'] as const) {
      chosen = withContent(chosen, content, screen, 'last');
      seen.push(chosen.diagrams);
    }

    expect(seen).toEqual(['last', 'off', 'last', 'off', 'last']);
  });

  test('the old choice is not changed', () => {
    const start = choice({ diagrams: 'top' });
    withContent(start, 'lyrics', view(), 'top');

    expect(start).toEqual(choice({ diagrams: 'top' }));
  });
});

describe('orderSongs', () => {
  const titled = (titles: string[]) => titles.map((title) => ({ title }));

  test.each<[string, string[], string[]]>([
    ['á sorts with a', ['Azúr', 'Alma', 'Ábra'], ['Ábra', 'Alma', 'Azúr']],
    ['an accent typed separately sorts the same way', ['Azúr', 'Alma', 'A\u0301bra'], ['A\u0301bra', 'Alma', 'Azúr']],
    ['capital letters make no difference', ['Bor', 'alma'], ['alma', 'Bor']],
    ['cs is a letter of its own, after c', ['Csend', 'Cukor', 'Citrom'], ['Citrom', 'Cukor', 'Csend']],
    ['o and ó come before ö and ő', ['Őszi', 'Ozon', 'Öröm', 'Óda'], ['Óda', 'Ozon', 'Öröm', 'Őszi']],
    ['zs is a letter of its own, after z', ['Zsák', 'Zuhany', 'Zene'], ['Zene', 'Zuhany', 'Zsák']],
    ['numbers inside titles count as numbers', ['Song 10', 'Song 2', 'Song 1'], ['Song 1', 'Song 2', 'Song 10']],
    ['numbers at the start count as numbers', ['10 nights', '9 nights'], ['9 nights', '10 nights']],
    ['an empty list stays empty', [], []],
  ])('A to Z: %s', (_, titles, expected) => {
    expect(orderSongs(titled(titles), 'az')).toEqual(titled(expected));
  });

  const echoes = () => [
    { title: 'Echo', artist: 'Zora' },
    { title: 'Echo', artist: 'Béla' },
    { title: 'Echo', artist: 'Ádám' },
    { title: 'Alder', artist: 'Zed' },
  ];

  test('songs with the same title follow their artist, after the order of titles', () => {
    expect(orderSongs(echoes(), 'az').map(({ artist }) => artist)).toEqual(['Zed', 'Ádám', 'Béla', 'Zora']);
  });

  test('"chosen" keeps the order in which the songs were chosen', () => {
    expect(orderSongs(echoes(), 'chosen')).toEqual(echoes());
  });

  test.each(['az', 'chosen'] as const)('the list that is passed in is not changed (%s)', (order) => {
    const songs = echoes();
    orderSongs(songs, order);

    expect(songs).toEqual(echoes());
  });
});

describe('fileName', () => {
  test.each<[string, string, string | undefined, string]>([
    ['song and artist', 'Blue Door', 'Tin Sparrows', 'Blue Door - Tin Sparrows.pdf'],
    ['no artist', 'Blue Door', undefined, 'Blue Door.pdf'],
    ['an empty artist', 'Blue Door', '', 'Blue Door.pdf'],
    ['a forbidden character in the artist', 'Blue Door', 'AC/DC', 'Blue Door - AC DC.pdf'],
    ['forbidden characters next to spaces', 'Left : ? Right', undefined, 'Left Right.pdf'],
    ['forbidden characters at both ends', '?Why?', undefined, 'Why.pdf'],
    ['repeated spaces and spaces at both ends', '  Big   Red  ', undefined, 'Big Red.pdf'],
    ['dots at both ends', '...Dots...', undefined, 'Dots.pdf'],
    ['dots inside the name', 'A.B.C', undefined, 'A.B.C.pdf'],
    ['dots and spaces mixed at both ends', '. . Hidden . .', undefined, 'Hidden.pdf'],
    ['a dot at the start of the title and the end of the artist', '.quiet', 'Band Inc.', 'quiet - Band Inc.pdf'],
    ['other punctuation', "It's (live) & more, [v2]!", undefined, "It's (live) & more, [v2]!.pdf"],
    ['accents', 'Őszi fény', 'Ádám Űr', 'Őszi fény - Ádám Űr.pdf'],
    ['emoji', 'Sun ☀️ 👨‍👩‍👧', undefined, 'Sun ☀️ 👨‍👩‍👧.pdf'],
  ])('%s', (_, title, artist, expected) => {
    expect(fileName(title, artist)).toBe(expected);
  });

  test.each(['\\', '/', ':', '*', '?', '"', '<', '>', '|', '#', '%'])('%s becomes a space', (forbidden) => {
    expect(fileName(`Left${forbidden}Right`)).toBe('Left Right.pdf');
  });

  test.each(['', '   ', '...', '???', '\\/:*?"<>|#%', ' . ? . '])('a name with nothing left, "%s", becomes ChordFlow', (title) => {
    expect(fileName(title)).toBe('ChordFlow.pdf');
  });
});

describe('fileName: at most 200 bytes before ".pdf"', () => {
  const FAMILY = '👨‍👩‍👧‍👦'; // 25 bytes
  const stem = (name: string) => name.slice(0, -'.pdf'.length);
  const letters = (text: string) => Array.from(new Intl.Segmenter('hu', { granularity: 'grapheme' }).segment(text), (part) => part.segment);

  test.each<[string, string, string | undefined, string]>([
    ['200 plain letters are all kept', 'b'.repeat(200), undefined, 'b'.repeat(200)],
    ['a long plain name is cut', 'a'.repeat(300), undefined, 'a'.repeat(200)],
    ['the artist counts too', 'a'.repeat(150), 'z'.repeat(150), `${'a'.repeat(150)} - ${'z'.repeat(47)}`],
    ['accented letters take two bytes', 'ő'.repeat(150), undefined, 'ő'.repeat(100)],
    ['an accented letter is not cut in half', `a${'ő'.repeat(150)}`, undefined, `a${'ő'.repeat(99)}`],
    ['eight families are exactly 200 bytes', FAMILY.repeat(10), undefined, FAMILY.repeat(8)],
    ['a family emoji is not cut apart', `ab${FAMILY.repeat(10)}`, undefined, `ab${FAMILY.repeat(7)}`],
    ['no space is left at the end after the cut', `${'a'.repeat(199)} bbb`, undefined, 'a'.repeat(199)],
    ['no dot is left at the end after the cut', `${'a'.repeat(199)}.bbb`, undefined, 'a'.repeat(199)],
  ])('%s', (_, title, artist, expected) => {
    const name = fileName(title, artist);

    expect(name).toBe(`${expected}.pdf`);
    expect(Buffer.byteLength(stem(name), 'utf8')).toBeLessThanOrEqual(200);
  });

  test('a letter typed with a separate accent keeps its accent', () => {
    const name = stem(fileName('e\u0301'.repeat(150)));

    expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(200);
    expect(Buffer.byteLength(name, 'utf8')).toBeGreaterThan(196);
    expect(letters(name).filter((letter) => letter.normalize('NFC') !== 'é')).toEqual([]);
  });

  test('only whole family emoji remain, with the artist as well', () => {
    const name = stem(fileName(FAMILY.repeat(5), FAMILY.repeat(5)));

    expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(200);
    expect(letters(name).filter((letter) => ![FAMILY, ' ', '-'].includes(letter))).toEqual([]);
  });
});
