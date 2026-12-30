import { View } from 'react-native';

import type { Notation } from '@/settings/prefs';

import { ChoiceRow } from './choice-row';
import { SwitchRow } from './setting-rows';

type Props = { value: Notation; onChange: (value: Notation) => void };

/** How piano notes are shown. The Display panel and the PDF page both have these. */
export function NotationRows({ value, onChange }: Props) {
  return (
    <View>
      <View style={{ paddingVertical: 12 }}>
        <ChoiceRow
          label="Piano notes as"
          value={value.sheet ? 'sheet' : 'blocks'}
          onChange={(as) => onChange({ ...value, sheet: as === 'sheet' })}
          options={[
            { value: 'blocks', label: 'Blocks' },
            { value: 'sheet', label: 'Sheet music' },
          ]}
        />
      </View>
      {value.sheet && <SwitchRow label="Note names" value={value.names} onChange={(names) => onChange({ ...value, names })} />}
    </View>
  );
}
