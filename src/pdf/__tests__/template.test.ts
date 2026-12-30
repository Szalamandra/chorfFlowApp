// Written from the "PDF", "Songbook" and "What a song shows" sections of PLAN.md.
import type { ChordNaming } from '@/music/chord';
import { chordNotes } from '@/music/chord-notes';
import { guitarShapes } from '@/music/guitar-shapes';
import type { PdfChoice, PdfContent, PdfView } from '@/pdf/content';
import { pageSize, pdfHtml } from '@/pdf/template';
import { DEFAULT_VIEW, type Instrument, type Layers } from '@/settings/prefs';
import { lineFromMarkup } from '@/song/samples';
import { SCHEMA_VERSION, type SongDoc } from '@/song/schema';

// Reading the HTML

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decode = (html: string) =>
  html.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity: string) => {
    if (!entity.startsWith('#')) return NAMED[entity.toLowerCase()] ?? whole;
    const code = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return String.fromCodePoint(code);
  });

/** Takes away the tags and the helper characters, then reads the entities. */
const plain = (html: string, gap = '') => decode(html.replace(/<[^>]*>/g, gap).replace(/&#8203;|&#x200b;|&nbsp;|\u200b/gi, ''));
const textOf = (html: string) => plain(html, ' ').replace(/\s+/g, ' ').trim();
const found = (html: string, pattern: RegExp) => Array.from(html.matchAll(pattern), (match) => match[1] ?? '');

const articles = (html: string) => found(html, /<article\b[^>]*>([\s\S]*?)<\/article>/g);
const body = (html: string) => articles(html).join('\n');
const visible = (html: string) => textOf(body(html));
const words = (html: string) =>
  found(html, /<div class="line[^>]*>([\s\S]*?)<\/div>/g)
    .map((line) => plain(line.replace(/<b>[\s\S]*?<\/b>/g, '')))
    .join('');
const chordNames = (html: string) => found(html, /<b>([^<]*)&nbsp;<\/b>/g).map((name) => plain(name));
const headings = (html: string, tag: 'h1' | 'h2') =>
  found(html, new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g')).map((inner) => plain(inner).trim());
const keyIn = (html: string) => /\bKey:?\s+([A-H][#b]?m?)(?![\p{L}#])/u.exec(textOf(html))?.[1];

/** The diagram cards. A fretboard is drawn with lines, and a keyboard only with rectangles. */
const cards = (html: string) =>
  html
    .split(/<div class="card(?: large)?">/)
    .slice(1)
    .map((card) => ({
      name: plain(/<b>([^<]*)<\/b>/.exec(card)?.[1] ?? ''),
      kind: card.includes('<line') ? 'guitar' : card.includes('<rect') ? 'piano' : 'none',
      html: card,
    }));
const cardNames = (html: string) => cards(html).map(({ name }) => name);

const footers = (html: string) => found(html, /content:\s*"((?:\\[\s\S]|[^"\\])*)"/g);
const cssText = (raw: string) => raw.replace(/\\([0-9a-fA-F]{1,6}) /g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)));

function expectSafeFooters(html: string) {
  for (const raw of footers(html)) {
    expect(raw).not.toMatch(/["<\n\r]/);
    expect(raw).not.toMatch(/\\(?![0-9a-fA-F]{1,6} )/);
    // CSS can't read half of a surrogate pair, so an emoji is one escape.
    expect(raw).not.toMatch(/\\d[89a-f][0-9a-f]{2} /i);
  }
}

const tabs = (html: string) =>
  Array.from(html.matchAll(/<pre style="font-size:\s*([\d.]+)pt;?">([\s\S]*?)<\/pre>/g), ([, size = '', inner = '']) => ({
    size: Number(size),
    rows: decode(
      inner
        .replace(/<br\s*\/?>/g, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&#8203;/g, ''),
    )
      .replace(/^\n|\n$/g, '')
      .split('\n'),
  }));

// Making songs and PDFs

type Part = [label: string, ...lines: string[]];
type Page = Parameters<typeof pdfHtml>[0]['page'];

let made = 0;
const song = (meta: Partial<SongDoc['meta']> & { title: string }, ...parts: Part[]): SongDoc => ({
  schemaVersion: SCHEMA_VERSION,
  id: `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  meta: { kind: 'lyrics', timeSignature: { beats: 4, unit: 4 }, capo: 0, links: [], notes: '', ...meta },
  sections: parts.map(([label, ...lines], s) => ({
    id: `s${s}`,
    label,
    blocks: lines.map((line, l) => lineFromMarkup(`s${s}-l${l}`, line)),
  })),
});

const viewOf = (instrument: Instrument = 'guitar', transpose = 0, layers: Partial<Layers> = {}): PdfView => ({
  layers: { ...DEFAULT_VIEW.layers, ...layers },
  transpose,
  instrument,
  inversions: DEFAULT_VIEW.inversions,
  notation: DEFAULT_VIEW.notation,
});

const choose = (more: Partial<PdfChoice> = {}): PdfChoice => ({ content: 'screen', details: true, labels: true, tabs: true, piano: true, diagrams: 'off', notation: null, ...more });

const PAGE: Page = { paper: 'a4', sideways: false, columns: 1, fontSize: 12 };

type Options = { view?: PdfView; page?: Partial<Page>; naming?: ChordNaming };

const one = (doc: SongDoc, choice = choose(), { view = viewOf(), page = {}, naming = 'english' }: Options = {}) =>
  pdfHtml({ songs: [{ song: doc, view }], book: null, choice, page: { ...PAGE, ...page }, naming });

const book = (songs: { song: SongDoc; view: PdfView }[], choice = choose(), title = 'Evening Set') =>
  pdfHtml({ songs, book: title, choice, page: PAGE, naming: 'english' });

const onScreen = (doc: SongDoc, view = viewOf()) => ({ song: doc, view });

const BASE = song(
  {
    title: 'Paper Lantern',
    artist: 'The Tin Sparrows',
    key: 'C',
    bpm: 137,
    timeSignature: { beats: 7, unit: 8 },
    notes: 'Slow down at the end',
    links: ['https://www.youtube.com/watch?v=qqq111'],
  },
  ['Verse 1', '[C]river stones are [Am]warm', 'nobody counts the [F]hours'],
  ['Chorus', 'stay a little [G]longer'],
);
const LINES = ['river stones are warm', 'nobody counts the hours', 'stay a little longer'];
const CHORDS = ['C', 'Am', 'F', 'G'];
const withCapo = (capo: number): SongDoc => ({ ...BASE, meta: { ...BASE.meta, capo } });

describe('pdfHtml: what each content shows', () => {
  test.each<[PdfContent, boolean, boolean, boolean, boolean]>([
    ['screen', true, true, true, true],
    ['screen', true, false, true, false],
    ['screen', false, true, false, true],
    ['lyrics', true, true, true, false],
    ['lyrics', false, true, true, false],
    ['chords', true, false, true, true],
    ['chords', false, false, true, true],
    ['guitar', false, false, true, true],
    ['piano', false, false, true, true],
  ])('%s, song page lyrics %s and chords %s: words %s, chords %s', (content, lyrics, chords, wordsShown, chordsShown) => {
    const html = one(BASE, choose({ content }), { view: viewOf('guitar', 0, { lyrics, chords }) });

    expect(html).toMatch(/^\s*<!DOCTYPE html>/i);
    if (wordsShown) for (const line of LINES) expect(words(html)).toContain(line);
    else expect(words(html).trim()).toBe('');
    expect(chordNames(html)).toEqual(chordsShown ? CHORDS : []);
  });

  test.each<[PdfContent, Instrument, Instrument]>([
    ['guitar', 'piano', 'guitar'],
    ['piano', 'guitar', 'piano'],
    ['screen', 'guitar', 'guitar'],
    ['screen', 'piano', 'piano'],
  ])('%s diagrams of a song on the %s side are for the %s', (content, instrument, expected) => {
    const html = one(BASE, choose({ content, diagrams: 'top' }), { view: viewOf(instrument) });

    expect(cards(html).map(({ kind }) => kind)).toEqual(CHORDS.map(() => expected));
  });

  test.each([true, false])('section labels switched %s', (labels) => {
    const html = one(BASE, choose({ labels }), { view: viewOf('guitar', 0, { labels: !labels }) });

    expect(headings(html, 'h2')).toEqual(labels ? ['Verse 1', 'Chorus'] : []);
  });

  test('with song details, they stand under the title, and the notes after the last line', () => {
    const html = one(BASE, choose(), { view: viewOf('guitar', 0, { details: false }) });
    const page = body(html);

    for (const fact of [/The Tin Sparrows/, /\b137\b/, /7\/8/]) expect(visible(html)).toMatch(fact);
    expect(visible(html)).not.toMatch(/capo/i);
    expect(page.indexOf('The Tin Sparrows')).toBeGreaterThan(page.indexOf('</h1>'));
    expect(page.indexOf('The Tin Sparrows')).toBeLessThan(page.indexOf('<i>'));
    expect(page.indexOf('Slow down at the end')).toBeGreaterThan(page.lastIndexOf('<i>'));
    expect(headings(html, 'h1')).toEqual(['Paper Lantern']);
  });

  test('with song details, the capo is named', () => {
    expect(visible(one(withCapo(3)))).toMatch(/capo\D{0,12}3/i);
  });

  test('without song details there is no artist, capo, BPM, time signature or notes, but the key stays', () => {
    const html = one(withCapo(3), choose({ details: false }));

    for (const fact of [/Sparrows/, /137/, /7\/8/, /capo/i, /Slow down/]) expect(visible(html)).not.toMatch(fact);
    expect(visible(html)).toContain('Paper Lantern');
    expect(keyIn(body(html))).toBe('C');
  });

  test.each([true, false])('links are never printed (details %s)', (details) => {
    expect(one(BASE, choose({ details }))).not.toMatch(/youtube|qqq111/);
  });

  test('diagrams switched off: none, even when the song page shows them', () => {
    expect(cards(one(BASE, choose(), { view: viewOf('guitar', 0, { diagrams: true }) }))).toEqual([]);
  });
});

describe('pdfHtml: key and chord names', () => {
  // Stored in C as C, Am, F, G. Guitar moves by the transpose, piano by the transpose plus the capo.
  test.each<[Instrument, number, number, ChordNaming, string, string]>([
    ['guitar', 0, 0, 'english', 'C', 'C Am F G'],
    ['guitar', -1, 0, 'english', 'B', 'B G#m E F#'],
    ['guitar', -1, 0, 'hungarian', 'H', 'H G#m E F#'],
    ['guitar', 2, 0, 'english', 'D', 'D Bm G A'],
    ['guitar', 2, 0, 'hungarian', 'D', 'D Hm G A'],
    ['guitar', 0, 2, 'english', 'C', 'C Am F G'],
    ['piano', 0, 2, 'english', 'D', 'D Bm G A'],
    ['guitar', -1, 2, 'english', 'B', 'B G#m E F#'],
    ['piano', -1, 2, 'english', 'Db', 'Db Bbm Gb Ab'],
    ['piano', -1, 2, 'hungarian', 'Db', 'Db Bm Gb Ab'],
    ['piano', 2, 2, 'english', 'E', 'E C#m A B'],
    ['piano', 2, 2, 'hungarian', 'E', 'E C#m A H'],
    ['piano', -4, 2, 'english', 'Bb', 'Bb Gm Eb F'],
    ['piano', -4, 2, 'hungarian', 'B', 'B Gm Eb F'],
  ])('%s, transposed %i, capo %i, %s names: key %s, chords %s', (instrument, transpose, capo, naming, key, chords) => {
    for (const details of [true, false]) {
      const html = one(withCapo(capo), choose({ details }), { view: viewOf(instrument, transpose), naming });

      expect(keyIn(body(html))).toBe(key);
      expect(chordNames(html)).toEqual(chords.split(' '));
    }
  });

  test.each<[PdfContent, Instrument, string, string]>([
    ['guitar', 'piano', 'C', 'C Am F G'],
    ['piano', 'guitar', 'D', 'D Bm G A'],
  ])('the %s sheet of a song on the %s side has its own key and chords', (content, instrument, key, chords) => {
    const html = one(withCapo(2), choose({ content }), { view: viewOf(instrument) });

    expect(keyIn(body(html))).toBe(key);
    expect(chordNames(html)).toEqual(chords.split(' '));
  });

  test('the key stands under the title of a lyrics-only PDF too', () => {
    expect(keyIn(body(one(BASE, choose({ content: 'lyrics', details: false }))))).toBe('C');
  });

  test('a song without a key has no "Key" text', () => {
    const keyless = song({ title: 'No Signature' }, ['', '[C]la la [G]la']);

    expect(visible(one(keyless, choose(), { view: viewOf('guitar', 2) }))).not.toMatch(/\bKey\b/);
  });
});

describe('pdfHtml: all text is escaped', () => {
  const NASTY = `<script>alert("x")</script> & 'y' \\ </style> {a:b} 😀 árvíztűrő`;
  const nasty = song(
    { title: `${NASTY} title`, artist: `${NASTY} artist`, notes: `${NASTY} notes` },
    [`${NASTY} label`, `${NASTY} line`, '[<&">]mark'],
  );

  function expectEscaped(html: string) {
    expect(html).not.toContain(NASTY);
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html.match(/<\/style/gi)).toHaveLength(html.match(/<style\b/gi)?.length ?? 0);
    expectSafeFooters(html);
  }

  test('one song: nothing unescaped, and every text arrives intact', () => {
    const html = one(nasty);

    expectEscaped(html);
    expect(headings(html, 'h1')).toEqual([`${NASTY} title`]);
    expect(headings(html, 'h2')).toEqual([`${NASTY} label`]);
    expect(words(html)).toContain(`${NASTY} line`);
    expect(visible(html)).toContain(`${NASTY} artist`);
    expect(visible(html)).toContain(`${NASTY} notes`);
    expect(chordNames(html)).toContain('<&">');
    expect(footers(html).map(cssText)).toContain(`${NASTY} title`);
  });

  test('a songbook: the book title is escaped too', () => {
    const html = book([onScreen(nasty), onScreen(BASE)], choose(), `${NASTY} book`);

    expectEscaped(html);
    expect(textOf(articles(html)[0] ?? '')).toContain(`${NASTY} book`);
    expect(textOf(articles(html)[0] ?? '')).toContain(`${NASTY} title`);
  });

  test('every line of longer notes is printed', () => {
    const html = one(song({ title: 'Two Notes', notes: 'first remark\nsecond remark' }, ['', 'la la']));

    expect(visible(html)).toContain('first remark');
    expect(visible(html)).toContain('second remark');
  });

  test('the footer has the song title, the page number and the number of pages', () => {
    const html = one(BASE);

    expect(footers(html).map(cssText)).toContain('Paper Lantern');
    expect(html).toContain('counter(page)');
    expect(html).toContain('counter(pages)');
  });
});

const pages = (['a4', 'letter'] as const).flatMap((paper) =>
  [false, true].flatMap((sideways) => ([1, 2] as const).map((columns) => ({ paper, sideways, columns }))),
);

describe('pdfHtml: tab lines', () => {
  const TOP = 'e|--0---2--|  x2';
  const SECOND = 'B|--1---3--|';
  const ALONE = 'G|--0-------|';
  const riff = song({ title: 'Tab Walk' }, ['Riff', 'count to four', TOP, SECOND, 'then we sing', ALONE]);
  const tabLine = (length: number) => `e|${'-'.repeat(length - 3)}|`;

  test.each([0, 2])('neighbouring tab lines stay together, exactly as written (transpose %i)', (transpose) => {
    const html = one(riff, choose(), { view: viewOf('guitar', transpose) });

    expect(tabs(html).map(({ rows }) => rows)).toEqual([[TOP, SECOND], [ALONE]]);
    expect(words(html)).toContain('count to four');
    expect(words(html)).toContain('then we sing');
  });

  test('a line with a chord on it is not printed as a tab', () => {
    const html = one(song({ title: 'Chorded' }, ['', '[Am]e|--0---2--|']));

    expect(tabs(html)).toEqual([]);
    expect(words(html)).toContain('e|--0---2--|');
    expect(chordNames(html)).toEqual(['Am']);
  });

  test('all tab lines of a song have the same size', () => {
    const html = one(song({ title: 'Mixed' }, ['A', tabLine(160), 'words between', tabLine(20)], ['B', tabLine(20)]));

    expect(tabs(html)).toHaveLength(3);
    expect(new Set(tabs(html).map(({ size }) => size)).size).toBe(1);
  });

  test('a very long tab line makes the tabs smaller', () => {
    const size = (length: number) => tabs(one(song({ title: 'Long' }, ['', tabLine(length)])))[0]?.size ?? NaN;

    expect(size(160)).toBeLessThan(size(20));
  });

  test('in a songbook, a long tab line only shrinks the tabs of its own song', () => {
    const short = song({ title: 'Short' }, ['', tabLine(20)]);
    const html = book([onScreen(song({ title: 'Long' }, ['', tabLine(200)])), onScreen(short)]);

    expect(tabs(articles(html)[2] ?? '')).toEqual(tabs(one(short)));
  });

  const SIDES = { a4: [595, 842], letter: [612, 792] } as const;

  test.each(pages)('the longest tab line fits: $paper, sideways $sideways, $columns column(s)', ({ paper, sideways, columns }) => {
    const width = SIDES[paper][sideways ? 1 : 0];
    const column = (width - 2 * 42 - (columns - 1) * 26) / columns;

    for (const length of [40, 70, 100, 220]) {
      const [tab] = tabs(one(song({ title: 'Fit' }, ['', tabLine(length), tabLine(12)]), choose(), { page: { paper, sideways, columns } }));

      expect(tab?.rows).toEqual([tabLine(length), tabLine(12)]);
      expect(tab?.size).toBeGreaterThan(0);
      expect(length * (tab?.size ?? NaN) * 0.602).toBeLessThanOrEqual(column + 0.01);
    }
  });
});

describe('pdfHtml: chord diagrams', () => {
  const first = song({ title: 'First' }, ['', '[G]one [C]two']);
  const second = song({ title: 'Second' }, ['', '[C]three [Am]four [G]five']);
  const strummed = song({ title: 'Strummed' }, ['', '[C]six [G]seven']);
  const played = song({ title: 'Played' }, ['', '[C]eight [G]nine']);

  test('at the top: inside the song, under the title and above the words', () => {
    const html = one(BASE, choose({ diagrams: 'top' }));
    const card = html.indexOf('<div class="card');

    expect(articles(html)).toHaveLength(1);
    expect(cardNames(articles(html)[0] ?? '').sort()).toEqual(['Am', 'C', 'F', 'G']);
    expect(card).toBeGreaterThan(html.indexOf('</h1>'));
    expect(card).toBeLessThan(html.indexOf('<i>'));
  });

  test.each<Instrument>(['guitar', 'piano'])('on the last page: larger, alphabetical, and only there (%s)', (instrument) => {
    const html = one(BASE, choose({ diagrams: 'last' }), { view: viewOf(instrument) });
    const [songPage = '', chordPage = ''] = articles(html);

    expect(articles(html)).toHaveLength(2);
    expect(cards(songPage)).toEqual([]);
    expect(cardNames(chordPage)).toEqual(['Am', 'C', 'F', 'G']);
    expect(chordPage.match(/<div class="card large">/g)).toHaveLength(4);
    expect(cards(chordPage).map(({ kind }) => kind)).toEqual(CHORDS.map(() => instrument));
  });

  test('on the last page a fretboard has finger numbers', () => {
    const [, c] = cards(articles(one(BASE, choose({ diagrams: 'last' })))[1] ?? '');

    expect(c?.html).toMatch(/<text\b[^>]*>[1-4]<\/text>/);
  });

  test('on the last page a keyboard has note names', () => {
    const [, c] = cards(articles(one(BASE, choose({ content: 'piano', diagrams: 'last' })))[1] ?? '');

    for (const note of ['C', 'E', 'G']) expect(c?.html).toContain(`>${note}</text>`);
  });

  test('chords shared by two songs appear once on the last page', () => {
    const html = book([onScreen(first), onScreen(second)], choose({ diagrams: 'last' }));
    const pages = articles(html);

    expect(pages).toHaveLength(4);
    expect(pages.slice(0, 3).flatMap(cards)).toEqual([]);
    expect(cardNames(pages[3] ?? '')).toEqual(['Am', 'C', 'G']);
  });

  test('songs for different instruments give a guitar group and a piano group', () => {
    const html = book([onScreen(strummed), onScreen(played, viewOf('piano'))], choose({ diagrams: 'last' }));
    const all = cards(articles(html)[3] ?? '');
    const namesFor = (wanted: string) => all.filter(({ kind }) => kind === wanted).map(({ name }) => name);

    expect(all).toHaveLength(4);
    expect(namesFor('guitar')).toEqual(['C', 'G']);
    expect(namesFor('piano')).toEqual(['C', 'G']);
  });

  test('the diagrams have the chord names that are printed', () => {
    const html = one(withCapo(2), choose({ content: 'piano', diagrams: 'last' }));

    expect(cardNames(articles(html)[1] ?? '')).toEqual(['A', 'Bm', 'D', 'G']);
  });

  test('a mark such as N.C. has no diagram', () => {
    const html = one(song({ title: 'Mark' }, ['', '[N.C.]hush [C]now']), choose({ diagrams: 'top' }));

    expect(chordNames(html)).toEqual(['N.C.', 'C']);
    expect(cardNames(html)).toEqual(['C']);
  });

  test.each(['top', 'last'] as const)('a chord without a checked shape says so (diagrams: %s)', (diagrams) => {
    const chord = { root: 'C', suffix: 'maj13#11' };
    expect(chordNotes(chord)).not.toBeNull();
    expect(guitarShapes(chord)).toEqual([]);

    const html = one(song({ title: 'Rare' }, ['', '[Cmaj13#11]odd']), choose({ diagrams }));

    expect(cardNames(html)).toEqual(['Cmaj13#11']);
    expect(visible(html)).toContain('No checked shape');
    expect(visible(one(BASE, choose({ diagrams })))).not.toContain('No checked shape');
  });
});

describe('pdfHtml: songbook', () => {
  const alder = song({ title: 'Alder Road', artist: 'Mira Vale', key: 'C' }, ['Verse', '[C]one small [G]light']);
  const birch = song({ title: 'Birch Song', key: 'F' }, ['Verse', '[F]two tall [C]trees']);
  const cedar = song({ title: 'Cedar Hill', artist: 'Tamás Őz' }, ['Verse', '[Am]three white [G]doves']);
  const chosen = [onScreen(cedar), onScreen(alder, viewOf('guitar', 2)), onScreen(birch)];

  test('the first page has the book title and the songs with their artists, in the order given', () => {
    const [list = '', ...rest] = articles(book(chosen));
    const items = found(list, /<li\b[^>]*>([\s\S]*?)<\/li>/g).map(textOf);

    expect(rest).toHaveLength(3);
    expect(textOf(list)).toContain('Evening Set');
    expect(items).toHaveLength(3);
    expect(items[0]).toContain('Cedar Hill');
    expect(items[0]).toContain('Tamás Őz');
    expect(items[1]).toContain('Alder Road');
    expect(items[1]).toContain('Mira Vale');
    expect(items[2]).toContain('Birch Song');
    expect(textOf(list)).not.toContain('undefined');
  });

  test('every song has its own page, with its number before the title', () => {
    const titles = articles(book(chosen))
      .slice(1)
      .map((page) => headings(page, 'h1')[0]);

    expect(titles[0]).toMatch(/^1\W*Cedar Hill$/);
    expect(titles[1]).toMatch(/^2\W*Alder Road$/);
    expect(titles[2]).toMatch(/^3\W*Birch Song$/);
  });

  test('every song is in its own key', () => {
    const pages = articles(book(chosen)).slice(1);

    expect(pages.map(keyIn)).toEqual([undefined, 'D', 'F']);
    expect(pages.map(chordNames)).toEqual([
      ['Am', 'G'],
      ['D', 'A'],
      ['F', 'C'],
    ]);
  });

  test('details and labels switched off count for all songs', () => {
    const pages = articles(book(chosen, choose({ details: false, labels: false }))).slice(1);

    expect(textOf(pages.join(' '))).not.toMatch(/Tamás Őz|Mira Vale|4\/4/);
    expect(pages.flatMap((page) => headings(page, 'h2'))).toEqual([]);
  });

  test('diagrams switched on count for all songs', () => {
    const pages = articles(book(chosen, choose({ diagrams: 'top' }))).slice(1);

    expect(pages.map((page) => cardNames(page).sort())).toEqual([
      ['Am', 'G'],
      ['A', 'D'],
      ['C', 'F'],
    ]);
  });

  test('each song title is in a footer', () => {
    const titles = footers(book(chosen)).map(cssText);

    for (const title of ['Cedar Hill', 'Alder Road', 'Birch Song']) expect(titles).toContainEqual(expect.stringContaining(title));
  });

  test('a single song has no list and no number', () => {
    const html = one(alder);

    expect(articles(html)).toHaveLength(1);
    expect(html).not.toMatch(/<li\b/);
    expect(headings(html, 'h1')).toEqual(['Alder Road']);
  });
});

describe('page size', () => {
  test.each([
    ['a4', false, 595, 842],
    ['a4', true, 842, 595],
    ['letter', false, 612, 792],
    ['letter', true, 792, 612],
  ] as const)('%s, sideways %s: %i by %i points', (paper, sideways, width, height) => {
    expect(pageSize({ paper, sideways })).toEqual({ width, height });
    expect(one(BASE, choose(), { page: { paper, sideways } })).toMatch(new RegExp(`size:\\s*${width}pt ${height}pt`));
  });
});

describe('pdfHtml: the song document is not changed', () => {
  test.each<PdfContent>(['screen', 'lyrics', 'chords', 'guitar', 'piano'])('%s, as one song and in a songbook', (content) => {
    const doc = withCapo(2);
    const other = song({ title: 'Other', key: 'Am' }, ['', '[Am]la [E]la']);
    const view = viewOf('piano', 3, { lyrics: false });
    const choice = choose({ content, details: false, diagrams: 'last' });
    const before = structuredClone({ doc, other, view, choice });

    one(doc, choice, { view, naming: 'hungarian' });
    book([onScreen(doc, view), onScreen(other, view)], choice);

    expect({ doc, other, view, choice }).toEqual(before);
  });
});

describe('pdfHtml: guitar tabs', () => {
  const EIGHTH = 240;
  const bar = (id: string, notes: [string: number, fret: number][]) => ({
    id,
    notes: notes.map(([string, fret], i) => ({ id: `${id}-n${i}`, tick: i * EIGHTH, durationTicks: EIGHTH, string, fret })),
  });
  const tab = (bars: number, tuning = [64, 59, 55, 50, 45, 40]) => ({
    type: 'tab' as const,
    id: 'tab',
    timeSignature: { beats: 4, unit: 4 as const },
    tuning,
    measures: Array.from({ length: bars }, (_, i) => bar(`b${i}`, [[6, 23], [5, 17], [4, 19]])),
  });
  const withTab = (bars = 8, tuning?: number[]): SongDoc => {
    const base = song({ title: 'Riff' }, ['Verse', 'plain words'], ['Theme']);
    return { ...base, sections: base.sections.map((section, i) => (i === 1 ? { ...section, blocks: [tab(bars, tuning)] } : section)) };
  };
  const rows = (html: string) => html.match(/<div class="line tab">/g)?.length ?? 0;
  const drawn = (html: string) => [...html.matchAll(/<svg style="width:([\d.]+)pt"/g)].map(([, width]) => Number(width));

  test('every fret number is printed once', () => {
    expect((one(withTab()).match(/>23</g) ?? []).length).toBe(8);
  });

  test.each(pages)('no row is wider than its column: $paper, sideways $sideways, $columns column(s)', ({ paper, sideways, columns }) => {
    const { width } = pageSize({ paper, sideways });
    const column = (width - 84 - 26 * (columns - 1)) / columns;
    for (const fontSize of [8, 12, 24]) {
      const widths = drawn(one(withTab(), choose(), { page: { paper, sideways, columns, fontSize } }));
      expect(widths.length).toBeGreaterThan(0);
      expect(Math.max(...widths)).toBeLessThanOrEqual(column + 0.1);
    }
  });

  test('"Guitar tab" shows only the tabs, with the names of their sections', () => {
    const html = one(withTab(), choose({ content: 'tab' }));
    expect(rows(html)).toBeGreaterThan(0);
    expect(visible(html)).toContain('Theme');
    expect(visible(html)).not.toMatch(/Verse|plain words/);
  });

  test('the switch and the Piano side leave the tabs out', () => {
    expect(rows(one(withTab(), choose({ tabs: false })))).toBe(0);
    expect(rows(one(withTab(), choose({ content: 'piano' })))).toBe(0);
  });

  test('an unusual tuning is named once, and moved chords say that the tab stays', () => {
    const html = one(withTab(8, [64, 59, 55, 50, 45, 38]), choose(), { view: viewOf('guitar', 2) });
    expect(visible(html).match(/Tuning: Drop D, D A D G B E/g)).toHaveLength(1);
    expect(visible(html)).toContain('The guitar tabs stay in the key they were written in.');
    expect(visible(one(withTab()))).not.toMatch(/Tuning|stay in the key/);
  });

  test('a section counts three lines for each row of a tab', () => {
    const kept = (bars: number) => /<section class="keep"><h2>Theme/.test(one(withTab(bars)));
    expect([rows(one(withTab(1))), kept(1)]).toEqual([1, true]);
    expect(rows(one(withTab(30)))).toBeGreaterThan(2);
    expect(kept(30)).toBe(false);
  });
});

describe('pdfHtml: piano notes', () => {
  /** Two notes for each hand in every bar, from C2 to C5. */
  const piano = (bars: number, low = 36, high = 72) => ({
    type: 'piano' as const,
    id: 'piano',
    timeSignature: { beats: 4, unit: 4 as const },
    measures: Array.from({ length: bars }, (_, b) => ({
      id: `p${b}`,
      notes: [
        { id: `p${b}-1`, tick: 0, durationTicks: 1920, midi: low, hand: 'L' as const },
        { id: `p${b}-2`, tick: 0, durationTicks: 480, midi: high, hand: 'R' as const },
        { id: `p${b}-3`, tick: 960, durationTicks: 240, midi: high - 1, hand: 'R' as const },
      ],
    })),
  });
  const tab = {
    type: 'tab' as const,
    id: 'tab',
    timeSignature: { beats: 4, unit: 4 as const },
    tuning: [64, 59, 55, 50, 45, 40],
    measures: [{ id: 't1', notes: [{ id: 't1-1', tick: 0, durationTicks: 480, string: 6, fret: 23 }] }],
  };
  const withBlocks = (blocks: SongDoc['sections'][number]['blocks'], meta: Partial<SongDoc['meta']> = {}): SongDoc => {
    const base = song({ title: 'Nocturne', ...meta }, ['Verse', '[C]plain words'], ['Theme']);
    return { ...base, sections: base.sections.map((section, i) => (i === 1 ? { ...section, blocks } : section)) };
  };
  const both = withBlocks([tab, piano(4)]);
  const pictures = (html: string) => found(html, /<div class="piano">([\s\S]*?)<\/div>/g);
  const names = (html: string) => found(html, />([A-H][#b]?-?\d)<\/text>/g);
  const onPiano = { view: viewOf('piano') };

  test('every half tone from the lowest to the highest note has a line', () => {
    const [first = ''] = pictures(one(withBlocks([piano(1)]), choose({ content: 'notes' })));
    const lines = names(first);
    expect(lines).toHaveLength(37);
    expect([lines[0], lines[1], lines.at(-1)]).toEqual(['C5', 'B4', 'C2']);
  });

  test.each(pages)('a row fits its column and four fifths of the page: $paper, sideways $sideways, $columns column(s)', ({ paper, sideways, columns }) => {
    const { width, height } = pageSize({ paper, sideways });
    const column = (width - 84 - 26 * (columns - 1)) / columns;
    for (const fontSize of [8, 12, 24])
      for (const block of [piano(8), piano(8, 21, 108)]) {
        const drawn = pictures(one(withBlocks([block]), choose({ content: 'notes' }), { page: { paper, sideways, columns, fontSize } })).map((picture) => {
          const [, wide, x, y] = /width:([\d.]+)pt" [^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(picture) ?? [];
          return { width: Number(wide), height: (Number(wide) * Number(y)) / Number(x) };
        });
        expect(drawn.length).toBeGreaterThan(0);
        for (const row of drawn) {
          expect(row.width).toBeLessThanOrEqual(column + 0.1);
          expect(row.height).toBeLessThanOrEqual((height - 92) * 0.8 + 0.5);
        }
      }
  });

  test('"Piano notes" shows only them, whatever the song page shows', () => {
    const html = one(both, choose({ content: 'notes' }));
    expect(pictures(html).length).toBeGreaterThan(0);
    expect(html).not.toMatch(/class="line tab"/);
    expect(visible(html)).toContain('Theme');
    expect(visible(html)).not.toMatch(/Verse|plain words/);
  });

  test('"Full arrangement" shows words, chords, the tab and the piano notes', () => {
    const html = one(both, choose({ content: 'full' }), { view: viewOf('piano', 0, { lyrics: false }) });
    expect(words(html)).toContain('plain words');
    expect(chordNames(html)).toEqual(['C']);
    expect(html).toMatch(/class="line tab"/);
    expect(pictures(html).length).toBeGreaterThan(0);
  });

  test('a full arrangement with a capo has the chords of the guitarist, and says how the piano notes are written', () => {
    const capo = withBlocks([tab, piano(1)], { capo: 3 });
    const says = /The piano notes are written as they sound, without the capo\./;
    const html = one(capo, choose({ content: 'full' }), onPiano);
    expect(chordNames(html)).toEqual(['C']);
    expect(visible(html)).toMatch(says);
    expect(visible(one(both, choose({ content: 'full' })))).not.toMatch(says);
    expect(visible(one(capo, choose({ content: 'full', piano: false })))).not.toMatch(says);
    expect(visible(one(capo, choose({ content: 'notes' })))).not.toMatch(says);
  });

  test('the switch and the Guitar side leave the piano notes out', () => {
    expect(pictures(one(both, choose(), onPiano)).length).toBeGreaterThan(0);
    expect(pictures(one(both, choose({ piano: false }), onPiano))).toEqual([]);
    expect(pictures(one(both, choose()))).toEqual([]);
    expect(pictures(one(both, choose({ content: 'guitar' }), onPiano))).toEqual([]);
    expect(pictures(one(both, choose({ content: 'piano' }))).length).toBeGreaterThan(0);
  });

  test('the transpose moves the lines, and the capo does not', () => {
    const top = (transpose: number, capo = 0) => names(pictures(one(withBlocks([piano(1)], { capo }), choose({ content: 'notes' }), { view: viewOf('piano', transpose) }))[0] ?? '')[0];
    expect([top(0), top(2), top(-12 + 1), top(0, 5)]).toEqual(['C5', 'D5', 'C#4', 'C5']);
  });

  test('the hands are explained once, and only when both play', () => {
    const says = /Filled notes are for the right hand/g;
    expect(visible(one(withBlocks([piano(12)]), choose({ content: 'notes' }))).match(says)).toHaveLength(1);
    const right = { ...piano(2), measures: piano(2).measures.map((bar) => ({ ...bar, notes: bar.notes.filter(({ hand }) => hand === 'R') })) };
    expect(visible(one(withBlocks([right]), choose({ content: 'notes' })))).not.toMatch(says);
  });
});

describe('pdfHtml: chord charts', () => {
  /** 100 bars, the first with a name that HTML could misread. */
  const chart = song({ title: 'Bars', key: 'C', capo: 2 }, ['Solo']);
  chart.sections[0]!.blocks.push({
    type: 'chart',
    id: 'chart',
    timeSignature: { beats: 4, unit: 4 },
    measures: Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, chords: [{ id: `c${i}`, tick: 0, chord: i === 0 ? { text: 'A & <B>' } : { root: 'G', suffix: `${i}` } }] })),
  });
  const names = (html: string) => found(html, /<text[^>]*font-weight="bold"[^>]*>([^<]*)<\/text>/g).map(decode);
  const all = (root: string) => ['A & <B>', ...Array.from({ length: 99 }, (_, i) => `${root}${i + 1}`)];

  test.each<[PdfContent, string[]]>([
    ['screen', all('G')],
    ['chords', all('G')],
    ['guitar', all('G')],
    // As they sound with the capo on fret 2.
    ['piano', all('A')],
    ['lyrics', []],
  ])('%s: every bar once and in order, on every paper', (content, expected) => {
    for (const page of [{}, { columns: 2 as const, sideways: true }, { paper: 'letter' as const, fontSize: 24 }]) expect(names(one(chart, choose({ content }), { page }))).toEqual(expected);
  });

  test('a row never breaks: each one is a picture in a line of its own', () => {
    const rows = found(one(chart), /<div class="line tab">([\s\S]*?)<\/div>/g);
    expect(rows).toHaveLength(25);
    for (const row of rows) expect(row.match(/<svg /g)).toHaveLength(1);
  });
});
