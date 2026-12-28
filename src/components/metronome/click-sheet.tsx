import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Speed } from '@/metronome/beats';
import type { SongClock } from '@/practice/song-clock';
import type { AppPrefs } from '@/settings/prefs';
import type { TimeSignature } from '@/song/schema';

import { Button } from '../button';
import { Note } from '../note';
import { Sheet } from '../sheet';
import { BeatLights } from './beat-lights';
import { SoundAndLight } from './sound-and-light';
import { SpeedChooser } from './speed-chooser';
import type { Metronome } from './use-metronome';

type Props = {
  /** The one of the song. */
  bpm: number | undefined;
  timeSignature: TimeSignature;
  clock: SongClock;
  metronome: Metronome;
  choices: AppPrefs['metronome'];
  onChoices: (choices: AppPrefs['metronome']) => void;
  onKeep: (bpm: number) => void;
  onClose: () => void;
};

const EXPLANATIONS: Record<SongClock['clock'], string> = {
  bars: 'The click follows the bars of the song.',
  height: 'The click is steady. How fast the text scrolls depends only on the length of the song.',
  taps: 'The click is steady. The text follows your taps, so the two can drift apart.',
};

/** Finds the BPM of a song, and tries it out. */
export function ClickSheet({ bpm, timeSignature, clock, metronome: { player, steady, lights, silent }, choices, onChoices, onKeep, onClose }: Props) {
  const [chosen, setChosen] = useState<number | null>(bpm ?? null);
  const [trying, setTrying] = useState(false);
  useEffect(() => () => player.stop(), [player]);

  const speed = (value: number): Speed => ({ bpm: value, timeSignature });
  const change = (value: number) => {
    setChosen(value);
    steady.change(speed(value));
  };
  const stop = () => {
    player.stop();
    setTrying(false);
  };
  const tryOut = () => {
    if (chosen === null) return;
    steady.start(speed(chosen), Date.now() / 1000);
    setTrying(true);
  };

  const { beats, unit } = timeSignature;
  const paced = bpm !== undefined && Math.abs(clock.pace - 1) > 0.005;
  return (
    <Sheet title="Metronome" onClose={onClose}>
      <Note>
        {bpm === undefined ? 'How fast is this song? Tap the button in time with it, at least three times.' : EXPLANATIONS[clock.clock]}
        {paced && ` The song is set to play ${clock.pace > 1 ? 'slower' : 'faster'}, so the click is at ${Math.round(bpm / clock.pace)} BPM.`}
        {unit === 8 && ` The BPM counts quarter notes. In ${beats}/8, that is every second beat.`}
      </Note>
      <View style={{ paddingVertical: 12, gap: 12, alignItems: 'center' }}>
        {choices.light && chosen !== null && <BeatLights lights={lights} beats={beats} size={22} width={260} />}
        <SpeedChooser bpm={chosen} onChange={change} onTap={stop} />
      </View>
      {chosen !== null && <Button label={trying ? 'Stop' : 'Try it'} icon={trying ? 'stop' : 'play'} onPress={trying ? stop : tryOut} />}
      {chosen !== null && chosen !== bpm && (
        <>
          <Button label="Keep in the song" kind="main" onPress={() => onKeep(chosen)} />
          {clock.clock === 'bars' && !clock.estimated && <Note>The song then plays at this BPM, and the length you set goes away.</Note>}
        </>
      )}
      <View style={{ paddingTop: 8 }}>
        <SoundAndLight value={choices} silent={silent} onChange={(choice) => onChoices({ ...choices, ...choice })} />
      </View>
    </Sheet>
  );
}
