// What a song shows, and in which key. See "What a song shows" in PLAN.md.
import type { Layers, SongViewPrefs } from '@/settings/prefs';

export type ViewName = 'lyrics' | 'chords' | 'diagrams';

const VIEWS: Record<ViewName, Pick<Layers, 'lyrics' | 'chords' | 'diagrams'>> = {
  lyrics: { lyrics: true, chords: false, diagrams: false },
  chords: { lyrics: true, chords: true, diagrams: false },
  diagrams: { lyrics: true, chords: true, diagrams: true },
};

/** The view these layers match, or null for a mix of the user's own. */
export function viewOf(layers: Layers): ViewName | null {
  const names = Object.keys(VIEWS) as ViewName[];
  return (
    names.find((name) => {
      const view = VIEWS[name];
      return view.lyrics === layers.lyrics && view.chords === layers.chords && view.diagrams === layers.diagrams;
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
