// Writes the pages of a PDF as HTML. See "PDF" and "Songbook" in PLAN.md.
// Android prints it without running any script, so everything here has to work with HTML and CSS alone.
import { drawChartRow, layoutChart, type NamedChart } from '@/music/chart-layout';
import { formatKey, formatNote, type ChordNaming } from '@/music/chord';
import { drawGuitar, drawPiano, type PianoRange } from '@/music/diagrams';
import { escapeXml as html } from '@/music/escape';
import { CHORD_SCALE, layoutLine } from '@/music/layout';
import { noteName } from '@/music/note-names';
import { drawPianoRow, isForTwoHands, layoutPiano } from '@/music/piano-layout';
import { drawSheetRow, roundedNote } from '@/music/sheet-layout';
import { drawTabRow, layoutTab } from '@/music/tab-layout';
import { stringNames, tuningNote } from '@/music/tunings';
import type { Instrument, PdfPrefs } from '@/settings/prefs';
import type { SongDoc, TabBlock } from '@/song/schema';
import { isSheet, sheetRows } from '@/song/sheet';
import { lowestToTell, shownItems, showSong, songFacts, TABS_IN_OWN_KEY, typedTabSize, type ShownChord, type ShownLine, type ShownPiano, type ShownSection, type ShownSong } from '@/song/shown';
import { partsOf } from '@/song/view';
import { paper, paperChart, paperGuitar, paperNotes, paperPiano, paperSheet, paperTab } from '@/theme/colors';

import { printedView, type PdfChoice, type PdfView } from './content';
import { LOGO } from './logo';

export type PrintedSong = { song: SongDoc; view: PdfView };
export type PdfRequest = {
  songs: readonly PrintedSong[];
  /** The title of a songbook, or null for a single song. */
  book: string | null;
  choice: PdfChoice;
  page: Omit<PdfPrefs, 'diagramsAt'>;
  naming: ChordNaming;
};

/** Page sizes in points (72 per inch), the unit expo-print uses. */
const SIZES = { a4: [595, 842], letter: [612, 792] } as const;
const MARGIN = { top: 42, side: 42, bottom: 50 };
const COLUMN_GAP = 26;
/** The size of the fret numbers of a tab, compared with the words. */
const FRET_SCALE = 0.75;
/** The size of the chord names in a chart. */
const CHART_SCALE = 0.95;
/** The size of the names in piano notes. */
const NOTE_SCALE = 0.75;
/** The height that a row of piano notes may take on a page. The rest is for the title and the name of a section. */
const HIGHEST_ROW = 0.8;
/** A section with more lines than this may continue on the next page. */
const KEEP_TOGETHER = 8;
/** A row of a tab is about as high as this many lines. */
const TAB_ROW_LINES = 3;
const CHART_ROW_LINES = 2;
/** The height of a line with chords, compared with the text size. */
const LINE_HEIGHT = 2;

export function pageSize({ paper: size, sideways }: Pick<PdfPrefs, 'paper' | 'sideways'>): { width: number; height: number } {
  const [short, long] = SIZES[size];
  return sideways ? { width: long, height: short } : { width: short, height: long };
}

/** Text for the inside of a CSS string. Everything that isn't a letter, a digit or a space is written as its number. */
const css = (text: string) => text.replace(/[^\p{L}\p{M}\p{N} ]/gu, (c) => `\\${(c.codePointAt(0) ?? 32).toString(16)} `);

function lyricLine({ text, chords }: ShownLine): string {
  const words = layoutLine(text, chords).map((word) => {
    // Most words have no chord. As plain text, they make long songbooks several times faster to print.
    if (word.every(({ chord }) => chord === null)) return html(word.map(({ text: letters }) => letters).join(''));
    const segments = word.map(
      ({ chord, text: letters, overhang, joins }) =>
        `<span class="segment${overhang ? ' overhang' : ''}">${chord === null ? '' : `<b>${html(chord)}&nbsp;</b>`}` +
        // The invisible character keeps the height of empty text.
        `<span class="lyric"><i>${html(letters)}&#8203;</i>${joins ? '<u></u>' : ''}</span></span>`,
    );
    return `<span class="word">${segments.join('')}</span>`;
  });
  return `<div class="line${text.trim() === '' && chords.length > 0 ? ' chords-only' : ''}">${words.join('')}&#8203;</div>`;
}

type Printed = { html: string; lines: number };

function tabRows(tab: TabBlock, { naming, page }: PdfRequest, column: number): Printed {
  const note = tuningNote(tab.tuning, naming);
  const rows = layoutTab(tab, column, page.fontSize * FRET_SCALE).map((row, i) => {
    const { svg } = drawTabRow(row, stringNames(tab.tuning, naming), paperTab);
    const picture = svg.replace('<svg ', `<svg style="width:${(row.width * row.scale).toFixed(1)}pt" `);
    return `<div class="line tab">${i === 0 && note ? `<p>${html(note)}</p>` : ''}${picture}</div>`;
  });
  return { html: rows.join('\n'), lines: rows.length * TAB_ROW_LINES };
}

function chartRows(chart: NamedChart, { page }: PdfRequest, column: number): Printed {
  const rows = layoutChart(chart, column, page.fontSize * CHART_SCALE).map((row) => {
    const { svg } = drawChartRow(row, paperChart);
    return `<div class="line tab">${svg.replace('<svg ', `<svg style="width:${row.width.toFixed(1)}pt" `)}</div>`;
  });
  return { html: rows.join('\n'), lines: rows.length * CHART_ROW_LINES };
}

/** Every half tone has a line on paper, so that high and low can be seen. */
function pianoRows(shown: ShownPiano, { naming, page }: PdfRequest, column: number): Printed {
  const maxHeight = (pageSize(page).height - MARGIN.top - MARGIN.bottom) * HIGHEST_ROW;
  const print = (rows: readonly { height: number; scale: number }[], pictures: readonly string[]): Printed => ({
    html: pictures.map((picture) => `<div class="piano">${picture}</div>`).join('\n'),
    lines: Math.ceil(rows.reduce((sum, row) => sum + row.height * row.scale, 0) / (page.fontSize * LINE_HEIGHT)),
  });
  const sized = (svg: string, row: { width: number; scale: number }) => svg.replace('<svg ', `<svg style="width:${(row.width * row.scale).toFixed(1)}pt" `);

  if (isSheet(shown)) {
    const rows = sheetRows(shown, naming, column, page.fontSize, maxHeight);
    return print(rows, rows.map((row) => `${sized(drawSheetRow(row, paperSheet).svg, row)}${roundedNote(row) ? `<p>${roundedNote(row)}</p>` : ''}`));
  }
  const { piano, accidentals } = shown;
  const note = isForTwoHands(piano) ? '<p>Filled notes are for the right hand, outlined notes for the left.</p>' : '';
  const rows = layoutPiano(piano, { width: column, size: page.fontSize * NOTE_SCALE, pitches: 'all', maxHeight });
  return print(rows, rows.map((row, i) => `${i === 0 ? note : ''}${sized(drawPianoRow(row, (midi) => noteName(midi, accidentals, naming), paperNotes).svg, row)}`));
}

/** The lines of a section, with the strings of a typed tab together in one block. */
function sectionLines(lines: ShownSection['lines'], request: PdfRequest, column: number, typedSize: number): Printed {
  const parts = shownItems(lines).map((item): Printed => {
    if (item.kind === 'words') return { html: lyricLine(item.line), lines: 1 };
    if (item.kind === 'tab') return tabRows(item.tab, request, column);
    if (item.kind === 'chart') return chartRows(item.chart, request, column);
    if (item.kind === 'piano') return pianoRows(item, request, column);
    return { html: `<pre style="font-size:${typedSize}pt">${item.lines.map(({ text }) => html(text)).join('\n')}</pre>`, lines: item.lines.length };
  });
  return { html: parts.map((part) => part.html).join('\n'), lines: parts.reduce((sum, part) => sum + part.lines, 0) };
}

function chordCard(chord: ShownChord, range: PianoRange | undefined, instrument: Instrument, naming: ChordNaming, large: boolean): string {
  const card = (content: string) => `<div class="card${large ? ' large' : ''}"><b>${html(chord.name)}</b>${content}</div>`;
  const picture = (svg: string, width: number) => svg.replace('<svg ', `<svg style="width:${width.toFixed(1)}pt" `);
  if (instrument === 'guitar') {
    const { guitar } = chord.voicing();
    const shape = guitar?.shapes[guitar.index];
    const lowest = lowestToTell(chord, naming);
    return card(shape ? picture(drawGuitar(shape, paperGuitar, !large).svg, large ? 92 : 58) + (lowest ? `<small>${html(lowest)}</small>` : '') : '<small>No checked shape</small>');
  }
  const { piano } = chord.voicing();
  if (!piano) return card('<small>Notes not known</small>');
  const keys = piano.map(({ midi, name: note }) => ({ midi, name: formatNote(note, naming) }));
  const { svg, ratio } = drawPiano(keys, { ...paperPiano }, !large, range);
  return card(picture(svg, ratio * (large ? 62 : 40)) + (large ? '' : `<small>${html(keys.map(({ name: note }) => note).join(', '))}</small>`));
}

type Prepared = PrintedSong & { shown: ShownSong; number: number | null };

function songPages({ song, view, shown, number }: Prepared, index: number, request: PdfRequest, logo: boolean): string {
  const { choice, page, naming } = request;
  const { title, artist, notes } = song.meta;
  const facts = [
    ...(shown.key ? [`Key ${formatKey(shown.key, naming)}`] : []),
    ...(choice.details ? songFacts(song.meta, view.instrument) : []),
  ];
  const { width } = pageSize(page);
  const column = (width - 2 * MARGIN.side - COLUMN_GAP * (page.columns - 1)) / page.columns;
  const typedSize = typedTabSize(shown.sections, page.fontSize, column);

  const sections = shown.sections.map(({ label, lines }, i) => {
    // The first section may always break, so that a title never stands alone on a page.
    const printed = sectionLines(lines, request, column, typedSize);
    const keep = i > 0 && printed.lines <= KEEP_TOGETHER;
    const name = label === null ? '' : `<h2>${html(label)}</h2>`;
    return `<section${keep ? ' class="keep"' : ''}>${name}${printed.html}</section>`;
  });
  const cards = choice.diagrams === 'top' ? [...shown.chords.values()].map((chord) => chordCard(chord, shown.pianoRange, view.instrument, naming, false)) : [];

  return `<article style="page: song${index}">
<header>${logo ? '<div class="logo"></div>' : ''}<h1>${number === null ? '' : `${number}. `}${html(title)}</h1>
${choice.details && artist ? `<p class="artist">${html(artist)}</p>` : ''}
${facts.length > 0 ? `<p>${html(facts.join(', '))}</p>` : ''}
${shown.tabsInOwnKey ? `<p>${TABS_IN_OWN_KEY}</p>` : ''}
${choice.content === 'full' && choice.piano && song.meta.capo > 0 && partsOf(song).piano ? '<p>The piano notes are written as they sound, without the capo.</p>' : ''}</header>
${cards.length > 0 ? `<div class="cards">${cards.join('')}</div>` : ''}
<div class="columns">${sections.join('\n')}
${choice.details && notes.trim() !== '' ? `<section class="notes">${html(notes.trim())}</section>` : ''}</div>
</article>`;
}

/** The title and the numbered list of a songbook. */
function contents(book: string, songs: readonly PrintedSong[]): string {
  const rows = songs.map(({ song: { meta } }) => `<li>${html(meta.title)}${meta.artist ? ` <span>${html(meta.artist)}</span>` : ''}</li>`);
  return `<article style="page: list">
<header><div class="logo"></div><h1>${html(book)}</h1></header>
<ol class="columns">${rows.join('')}</ol>
</article>`;
}

/** Every chord once for each instrument, for looking up while playing. */
function lastPage(songs: readonly Prepared[], naming: ChordNaming): string {
  const groups = (['guitar', 'piano'] as const).flatMap((instrument) => {
    const cards = new Map<string, { name: string; card: string }>();
    for (const { shown } of songs.filter(({ view }) => view.instrument === instrument)) {
      for (const chord of shown.chords.values()) {
        const { guitar, piano } = chord.voicing();
        // Songs can show the same chord in different ways. What looks the same appears once.
        const id = JSON.stringify([chord.name, guitar?.shapes[guitar.index]?.frets, piano?.map(({ name }) => name)]);
        if (!cards.has(id)) cards.set(id, { name: chord.name, card: chordCard(chord, shown.pianoRange, instrument, naming, true) });
      }
    }
    if (cards.size === 0) return [];
    const sorted = [...cards.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map(({ card }) => card);
    return [`<h2>${instrument === 'guitar' ? 'Guitar chords' : 'Piano chords'}</h2><div class="cards">${sorted.join('')}</div>`];
  });
  return groups.length > 0 ? `<article style="page: chords">${groups.join('')}</article>` : '';
}

/** A height in whole pixels. With a part of a pixel, the words of one line would stand at slightly different heights. */
const pixels = (points: number) => `${Math.round((points * 4) / 3)}px`;

export function pdfHtml(request: PdfRequest): string {
  const { songs, book, choice, page, naming } = request;
  const { width, height } = pageSize(page);
  const prepared = songs.map(({ song, view }, i): Prepared => {
    const printed = printedView(view, choice);
    return { song, view: printed, shown: showSong(song, printed, naming), number: book === null ? null : i + 1 };
  });
  const title = book ?? songs[0]?.song.meta.title ?? '';

  // Each song is a page type of its own. That starts it on a new page, and gives it its own line at the bottom.
  const footer = (name: string, text: string) => `@page ${name} { @bottom-left { content: "${css(text)}"; } }`;
  const footers = [
    footer('list', title),
    footer('chords', title),
    ...prepared.map(({ song, number }, i) => footer(`song${i}`, `${number === null ? '' : `${number}. `}${song.meta.title}`)),
  ];

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${html(title)}</title>
<style>
  @page {
    size: ${width}pt ${height}pt;
    margin: ${MARGIN.top}pt ${MARGIN.side}pt ${MARGIN.bottom}pt;
    @bottom-left { width: 80%; font: 9pt sans-serif; color: ${paper.textSecondary}; white-space: nowrap; overflow: hidden; }
    @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: ${paper.textSecondary}; }
  }
  ${footers.join('\n  ')}
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: ${paper.background}; color: ${paper.text}; font: ${page.fontSize}pt/1.35 sans-serif; overflow-wrap: anywhere; }
  h1 { font-size: ${Math.max(18, page.fontSize * 1.6)}pt; line-height: 1.2; margin: 0; }
  h2 { font-size: ${page.fontSize * 0.85}pt; color: ${paper.textSecondary}; margin: 0 0 3pt; break-after: avoid; }
  p { font-size: 10pt; color: ${paper.textSecondary}; margin: 2pt 0 0; }
  p.artist { font-size: 12pt; color: ${paper.text}; }
  header { margin-bottom: 14pt; break-after: avoid; }
  header::after { content: ''; display: block; clear: both; }
  .logo { float: right; width: 34pt; height: 34pt; margin-left: 12pt; background: url(${LOGO}) center / contain no-repeat; }
  .columns { columns: ${page.columns}; column-gap: ${COLUMN_GAP}pt; }
  section { margin-bottom: ${page.fontSize * 1.1}pt; }
  .keep, .line, .piano, pre, .card, li { break-inside: avoid; }
  /* A page never has the first or the last line of a section alone. */
  section > :nth-child(1 of .line) { break-after: avoid; }
  section > :nth-last-child(1 of .line) { break-before: avoid; }
  /* A row of piano notes can be almost as high as the page. Next to one, a line may stand alone, so that the row stays whole. */
  section > .line:has(+ .piano) { break-after: auto; }
  section > .piano + .line { break-before: auto; }
  .line { white-space: pre-wrap; line-height: ${pixels(page.fontSize * 1.35)}; margin-bottom: ${page.fontSize * 0.25}pt; }
  .word { display: inline-flex; flex-wrap: wrap; align-items: flex-end; vertical-align: bottom; max-width: 100%; }
  .segment { display: flex; flex-direction: column; max-width: 100%; }
  .segment b { color: ${paper.chord}; font-size: ${page.fontSize * CHORD_SCALE}pt; font-weight: 600; line-height: ${pixels(page.fontSize * CHORD_SCALE * 1.25)}; white-space: nowrap; }
  .overhang b { width: 0; }
  .lyric { display: flex; align-items: center; }
  .chords-only .lyric { display: none; }
  .lyric i { font-style: normal; white-space: pre-wrap; }
  .lyric u { flex: 1; align-self: stretch; position: relative; overflow: hidden; }
  .lyric u::before { content: ''; position: absolute; top: 50%; left: 1.5pt; right: 1.5pt; border-top: 0.8pt solid ${paper.textSecondary}; }
  .tab { white-space: normal; line-height: 1.2; margin-bottom: ${page.fontSize * 0.6}pt; }
  .piano { margin-bottom: ${page.fontSize * 0.8}pt; }
  .tab svg, .piano svg { display: block; }
  .tab p, .piano p { margin: 0 0 3pt; }
  pre { font-family: monospace; line-height: 1.25; margin: 0 0 ${page.fontSize * 0.5}pt; white-space: pre; }
  .notes { white-space: pre-wrap; font-size: 10pt; color: ${paper.textSecondary}; border-top: 0.6pt solid ${paper.border}; padding-top: 6pt; }
  .cards { display: flex; flex-wrap: wrap; gap: 8pt 10pt; margin-bottom: 14pt; }
  .card { display: flex; flex-direction: column; align-items: center; gap: 3pt; min-width: 58pt; }
  .card b { color: ${paper.chord}; font-size: 11pt; }
  .card small { font-size: 8pt; color: ${paper.textSecondary}; max-width: 70pt; text-align: center; }
  .large { min-width: 92pt; }
  .large b { font-size: 13pt; }
  .card svg { display: block; }
  ol { margin: 0; padding: 0; }
  /* Room for a number with three digits. */
  li { padding: 2pt 0; margin-left: 2.6em; }
  li span { color: ${paper.textSecondary}; font-size: 0.85em; }
</style>
</head>
<body>
${book === null ? '' : contents(book, songs)}
${prepared.map((song, i) => songPages(song, i, request, book === null)).join('\n')}
${choice.diagrams === 'last' ? lastPage(prepared, naming) : ''}
</body>
</html>`;
}
