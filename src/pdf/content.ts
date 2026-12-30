// What a PDF shows. See "PDF" and "Songbook" in PLAN.md.
import { splitLetters } from '@/music/graphemes';
import type { Instrument, Notation, PdfPrefs, SongbookPrefs, SongViewPrefs } from '@/settings/prefs';
import type { SongParts } from '@/song/shown';
import type { Parts } from '@/song/view';

export type PdfContent = 'screen' | 'lyrics' | 'chords' | 'guitar' | 'tab' | 'piano' | 'notes' | 'full';
export type PdfChoice = {
  content: PdfContent;
  details: boolean;
  labels: boolean;
  tabs: boolean;
  piano: boolean;
  diagrams: 'off' | PdfPrefs['diagramsAt'];
  /** How piano notes are printed, or null in a songbook, where each song has its own choice. */
  notation: Notation | null;
};
export type PdfView = Pick<SongViewPrefs, 'layers' | 'transpose' | 'instrument' | 'inversions' | 'notation'>;

/** The choice a PDF starts with: like the song page, or for a songbook with details and labels, but without diagrams. */
export function firstChoice(view: PdfView | null, diagramsAt: PdfPrefs['diagramsAt']): PdfChoice {
  if (!view) return { content: 'screen', details: true, labels: true, tabs: true, piano: true, diagrams: 'off', notation: null };
  const { details, labels, tabs, piano, diagrams } = view.layers;
  return { content: 'screen', details, labels, tabs, piano, diagrams: diagrams ? diagramsAt : 'off', notation: view.notation };
}

/** Changes the content, and with it the tabs, the piano notes and the diagrams. */
export function withContent(choice: PdfChoice, content: PdfContent, view: PdfView | null, diagramsAt: PdfPrefs['diagramsAt']): PdfChoice {
  const on = content === 'screen' ? (view?.layers.diagrams ?? false) : content === 'guitar' || content === 'piano';
  const { tabs, piano } = content === 'screen' && view ? view.layers : { tabs: content !== 'lyrics', piano: content !== 'lyrics' };
  return { ...choice, content, tabs, piano, diagrams: on ? diagramsAt : 'off' };
}

/** The instrument that a content is for. The others follow the song. */
const INSTRUMENTS: Partial<Record<PdfContent, Instrument>> = { guitar: 'guitar', tab: 'guitar', piano: 'piano', notes: 'piano', full: 'guitar' };

/** The contents to choose from for what a song has, or for a songbook without a view. */
export function contentsFor({ tabs, piano, onlyCharts }: Parts, view: PdfView | null): PdfContent[] {
  const single = view !== null;
  return [
    'screen',
    ...(single && onlyCharts ? [] : (['lyrics'] as const)),
    'chords',
    'guitar',
    ...(single && tabs ? (['tab'] as const) : []),
    'piano',
    ...(single && piano ? (['notes'] as const) : []),
    ...(single && tabs && piano ? (['full'] as const) : []),
  ];
}

/** Which switches for notes change something. A PDF with nothing else has none, because it would be empty. */
export function switchesFor({ tabs, piano }: Parts, content: PdfContent, view: PdfView | null): Parts {
  if (content === 'tab' || content === 'notes') return { tabs: false, piano: false };
  const only = content === 'full' ? undefined : (INSTRUMENTS[content] ?? view?.instrument);
  return { tabs: tabs && only !== 'piano', piano: piano && only !== 'guitar' };
}

/** The view settings that a song is printed with. */
export function printedView({ layers, transpose, instrument, inversions, notation: own }: PdfView, { content, details, labels, tabs, piano, diagrams, notation }: PdfChoice): PdfView & SongParts {
  const words = content !== 'tab' && content !== 'notes';
  return {
    transpose,
    inversions,
    notation: notation ?? own,
    instrument: INSTRUMENTS[content] ?? instrument,
    ...(content === 'full' ? { everyPart: true } : {}),
    layers: {
      details,
      labels,
      tabs,
      piano,
      diagrams: diagrams !== 'off',
      lyrics: content === 'screen' ? layers.lyrics : words,
      chords: content === 'screen' ? layers.chords : words && content !== 'lyrics',
    },
  };
}

/** Puts songs in the order of a songbook. They come in the order they were chosen. */
export function orderSongs<Song extends { title: string; artist?: string | null }>(songs: readonly Song[], order: SongbookPrefs['order']): Song[] {
  if (order === 'chosen') return [...songs];
  const compare = (a: string, b: string) => a.localeCompare(b, 'hu', { numeric: true });
  return [...songs].sort((a, b) => compare(a.title, b.title) || compare(a.artist ?? '', b.artist ?? ''));
}

const MAX_BYTES = 200;

function bytes(text: string): number {
  let count = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    count += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return count;
}

/** The name of the file, which Android's print screen also suggests when saving. */
export function fileName(title: string, artist?: string): string {
  const clean = (text: string) =>
    text
      .replace(/[\\/:*?"<>|#%\p{Cc}]/gu, ' ')
      .replace(/\s+/gu, ' ')
      .replace(/^[\s.]+|[\s.]+$/gu, '');
  let name = '';
  for (const letter of splitLetters(clean([title, artist].map((part) => clean(part ?? '')).filter(Boolean).join(' - ')))) {
    if (bytes(name + letter) > MAX_BYTES) break;
    name += letter;
  }
  return `${clean(name) || 'ChordFlow'}.pdf`;
}
