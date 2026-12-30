import { Fragment } from 'react';
import { View } from 'react-native';

import type { AppPrefs, Layers, SongViewPrefs } from '@/settings/prefs';
import type { Parts } from '@/song/view';
import { themed } from '@/theme';

import { ChoiceRow } from './choice-row';
import { InversionSwitches } from './inversion-switches';
import { NotationRows } from './notation-rows';
import { SwitchRow, TextSizeRow } from './setting-rows';
import { Sheet } from './sheet';

const SIZES = [14, 16, 18, 20, 23, 26, 30, 34, 39, 44];
const LAYERS: [keyof Layers, string][] = [
  ['details', 'Song details'],
  ['labels', 'Section labels'],
  ['lyrics', 'Lyrics'],
  ['chords', 'Chords'],
  ['tabs', 'Guitar tabs'],
  ['piano', 'Piano notes'],
  ['diagrams', 'Chord diagrams'],
];

type Countdown = AppPrefs['countdown'];

const COUNTDOWNS: { value: Countdown; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 3, label: '3 s' },
  { value: 5, label: '5 s' },
  { value: 10, label: '10 s' },
];

type Props = {
  view: SongViewPrefs;
  /** What the song has. */
  parts: Parts;
  onChange: (view: SongViewPrefs) => void;
  /** Only in practice mode. */
  countdown?: { value: Countdown; onChange: (value: Countdown) => void };
  onClose: () => void;
};

/** Text size, and what a song shows. Hiding something never changes the song. */
export function DisplaySheet({ view, parts, onChange, countdown, onClose }: Props) {
  const styles = useStyles();
  const { fontSize, layers, instrument } = view;
  const offered = (layer: keyof Layers) =>
    layer === 'tabs' ? parts.tabs && instrument === 'guitar' : layer === 'piano' ? parts.piano && instrument === 'piano' : true;
  return (
    <Sheet title="Display" onClose={onClose}>
      <TextSizeRow sizes={SIZES} value={fontSize} onChange={(size) => onChange({ ...view, fontSize: size })} />
      {countdown && (
        <View style={styles.countdown}>
          <ChoiceRow label="Countdown before the first line" options={COUNTDOWNS} {...countdown} />
        </View>
      )}
      {LAYERS.filter(([layer]) => offered(layer)).map(([layer, label]) => (
        <Fragment key={layer}>
          <SwitchRow label={label} value={layers[layer]} onChange={(on) => onChange({ ...view, layers: { ...layers, [layer]: on } })} />
          {layer === 'piano' && layers.piano && <NotationRows value={view.notation} onChange={(notation) => onChange({ ...view, notation })} />}
        </Fragment>
      ))}
      <InversionSwitches view={view} onChange={onChange} />
    </Sheet>
  );
}

const useStyles = themed((c) => ({
  countdown: { borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 12 },
}));
