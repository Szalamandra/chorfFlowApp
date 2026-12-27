// What a song shows, and in which key. See "What a song shows" in PLAN.md.
import type { Layers, SongViewPrefs } from '@/settings/prefs';

import type { SongDoc } from './schema';

export type ViewName = 'lyrics' | 'chords' | 'diagrams';

const VIEWS: Record<ViewName, Pick<Layers, 'lyrics' | 'chords' | 'tabs' | 'diagrams'>> = {
  lyrics: { lyrics: true, chords: false, tabs: false, diagrams: false },
  chords: { lyrics: true, chords: true, tabs: true, diagrams: false },
  diagrams: { lyrics: true, chords: true, tabs: true, diagrams: true },
};

/** The view these layers match, or null for a mix of the user's own. Without a tab in the song, the layer for tabs doesn't matter. */
export function viewOf(layers: Layers, tabs: boolean): ViewName | null {
  const names = Object.keys(VIEWS) as ViewName[];
  return (
    names.find((name) => {
      const view = VIEWS[name];
      return view.lyrics === layers.lyrics && view.chords === layers.chords && (!tabs || view.tabs === layers.tabs) && view.diagrams === layers.diagrams;
    }) ?? null
  );
}

export function withView(layers: Layers, view: ViewName): Layers {
  return { ...layers, ...VIEWS[view] };
}

export const hasTab = ({ sections }: SongDoc) => sections.some(({ blocks }) => blocks.some(({ type }) => type === 'tab'));

/** How many semitones the stored chords move on the screen. A piano has no capo, so it gets the chords as they sound. */
export function shownShift(capo: number, { transpose, instrument }: Pick<SongViewPrefs, 'transpose' | 'instrument'>): number {
  return instrument === 'piano' ? transpose + capo : transpose;
}
