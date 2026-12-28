// What a song shows, and in which key. See "What a song shows" in PLAN.md.
import type { Layers, SongViewPrefs } from '@/settings/prefs';

import type { Block, SongDoc } from './schema';

export type ViewName = 'lyrics' | 'chords' | 'diagrams' | 'notes';

const VIEWS: Record<ViewName, Pick<Layers, 'lyrics' | 'chords' | 'tabs' | 'piano' | 'diagrams'>> = {
  lyrics: { lyrics: true, chords: false, tabs: false, piano: false, diagrams: false },
  chords: { lyrics: true, chords: true, tabs: true, piano: true, diagrams: false },
  diagrams: { lyrics: true, chords: true, tabs: true, piano: true, diagrams: true },
  notes: { lyrics: false, chords: false, tabs: true, piano: true, diagrams: false },
};

/** Which layers of notes a song has something for. */
export type Parts = Pick<Layers, 'tabs' | 'piano'> & {
  /** Charts, and no words at all. The words then have nothing to show. */
  onlyCharts?: boolean;
};

export function partsOf({ sections }: SongDoc): Parts {
  const some = (test: (block: Block) => boolean) => sections.some(({ blocks }) => blocks.some(test));
  const onlyCharts = some(({ type }) => type === 'chart') && !some((block) => block.type === 'lyric' && block.text.trim() !== '');
  return { tabs: some(({ type }) => type === 'tab'), piano: some(({ type }) => type === 'piano'), ...(onlyCharts ? { onlyCharts } : {}) };
}

/** The views to choose from. "Lyrics" and "Notes" need something to show. */
export function viewsFor({ tabs, piano, onlyCharts }: Parts): ViewName[] {
  return [...(onlyCharts ? [] : (['lyrics'] as const)), 'chords', 'diagrams', ...(tabs || piano ? (['notes'] as const) : [])];
}

/** The view these layers match, or null for a mix of the user's own. A layer for something the song doesn't have never matters. */
export function viewOf(layers: Layers, parts: Parts): ViewName | null {
  return (
    viewsFor(parts).find((name) => {
      const view = VIEWS[name];
      return (parts.onlyCharts || view.lyrics === layers.lyrics) && view.chords === layers.chords && (!parts.tabs || view.tabs === layers.tabs) && (!parts.piano || view.piano === layers.piano) && view.diagrams === layers.diagrams;
    }) ?? null
  );
}

export function withView(layers: Layers, view: ViewName): Layers {
  return { ...layers, ...VIEWS[view] };
}

/** How many semitones the stored chords move on the screen. A piano has no capo, so it gets the chords as they sound. */
export function shownShift(capo: number, { transpose, instrument }: Pick<SongViewPrefs, 'transpose' | 'instrument'>): number {
  return instrument === 'piano' ? transpose + capo : transpose;
}
