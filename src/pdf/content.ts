// What a PDF shows. See "PDF" and "Songbook" in PLAN.md.
import { splitLetters } from '@/music/graphemes';
import type { PdfPrefs, SongbookPrefs, SongViewPrefs } from '@/settings/prefs';

export type PdfContent = 'screen' | 'lyrics' | 'chords' | 'guitar' | 'tab' | 'piano';
export type PdfChoice = {
  content: PdfContent;
  details: boolean;
  labels: boolean;
  tabs: boolean;
  diagrams: 'off' | PdfPrefs['diagramsAt'];
};
export type PdfView = Pick<SongViewPrefs, 'layers' | 'transpose' | 'instrument'>;

/** The choice a PDF starts with: like the song page, or for a songbook with details and labels, but without diagrams. */
export function firstChoice(view: PdfView | null, diagramsAt: PdfPrefs['diagramsAt']): PdfChoice {
  if (!view) return { content: 'screen', details: true, labels: true, tabs: true, diagrams: 'off' };
  const { details, labels, tabs, diagrams } = view.layers;
  return { content: 'screen', details, labels, tabs, diagrams: diagrams ? diagramsAt : 'off' };
}

/** Changes the content, and with it the tabs and the diagrams. */
export function withContent(choice: PdfChoice, content: PdfContent, view: PdfView | null, diagramsAt: PdfPrefs['diagramsAt']): PdfChoice {
  const on = content === 'screen' ? (view?.layers.diagrams ?? false) : content === 'guitar' || content === 'piano';
  const tabs = content === 'screen' ? (view?.layers.tabs ?? true) : content !== 'lyrics' && content !== 'piano';
  return { ...choice, content, tabs, diagrams: on ? diagramsAt : 'off' };
}

/** The view settings that a song is printed with. */
export function printedView({ layers, transpose, instrument }: PdfView, { content, details, labels, tabs, diagrams }: PdfChoice): PdfView {
  return {
    transpose,
    instrument: content === 'tab' ? 'guitar' : content === 'guitar' || content === 'piano' ? content : instrument,
    layers: {
      details,
      labels,
      tabs,
      diagrams: diagrams !== 'off',
      lyrics: content === 'screen' ? layers.lyrics : content !== 'tab',
      chords: content === 'screen' ? layers.chords : content !== 'lyrics' && content !== 'tab',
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
