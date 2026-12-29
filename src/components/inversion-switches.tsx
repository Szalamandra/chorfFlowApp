import type { SongViewPrefs } from '@/settings/prefs';

import { SwitchRow } from './setting-rows';

type Props = { view: SongViewPrefs; onChange: (view: SongViewPrefs) => void };

/** How a song shows the lowest notes of its chords. The panel of a chord and the Display panel both have these. */
export function InversionSwitches({ view, onChange }: Props) {
  const { instrument, inversions } = view;
  const change = (changes: Partial<SongViewPrefs['inversions']>) => onChange({ ...view, inversions: { ...inversions, ...changes } });
  return (
    <>
      <SwitchRow label="Lowest notes in chord names" value={inversions.inNames} onChange={(inNames) => change({ inNames })} />
      {instrument === 'piano' && <SwitchRow label="Chords close together" value={inversions.close} onChange={(close) => change({ close })} />}
    </>
  );
}
