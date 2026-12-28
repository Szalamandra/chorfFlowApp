import type { AppPrefs } from '@/settings/prefs';

import { Note } from '../note';
import { SwitchRow } from '../setting-rows';

type Choice = Pick<AppPrefs['metronome'], 'sound' | 'light'>;

/** Switches for what a beat does. One of them always stays on. */
export function SoundAndLight({ value: { sound, light }, silent, onChange }: { value: Choice; silent: boolean; onChange: (choice: Choice) => void }) {
  return (
    <>
      <SwitchRow label="Sound" value={sound} onChange={(on) => onChange({ sound: on, light: light || !on })} />
      <SwitchRow label="Light" value={light} onChange={(on) => onChange({ sound: sound || !on, light: on })} />
      {silent && sound && <Note kind="danger">The sound can’t be played at the moment. The light still works.</Note>}
    </>
  );
}
