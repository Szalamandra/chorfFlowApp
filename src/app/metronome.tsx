import { useKeepAwake } from 'expo-keep-awake';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { BeatLights } from '@/components/metronome/beat-lights';
import { SoundAndLight } from '@/components/metronome/sound-and-light';
import { SpeedChooser } from '@/components/metronome/speed-chooser';
import { useMetronome } from '@/components/metronome/use-metronome';
import { Note } from '@/components/note';
import type { Speed } from '@/metronome/beats';
import { notSaved } from '@/problem';
import type { AppPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { themed } from '@/theme';

type Choices = AppPrefs['metronome'];

const TIME_SIGNATURES = {
  '2/4': { beats: 2, unit: 4 },
  '3/4': { beats: 3, unit: 4 },
  '4/4': { beats: 4, unit: 4 },
  '6/8': { beats: 6, unit: 8 },
} as const satisfies Record<Choices['timeSignature'], Speed['timeSignature']>;

const speedOf = ({ bpm, timeSignature }: Choices): Speed => ({ bpm, timeSignature: TIME_SIGNATURES[timeSignature] });

/** The metronome on its own, for playing without a song. */
export default function MetronomeScreen() {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const { settings, update } = useSettings();
  // Kept here as well, because quick taps on a button are faster than saving.
  const [choices, setChoices] = useState(settings.metronome);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { player, steady, lights, silent } = useMetronome(choices.sound);
  // The browser can refuse, and then warns when it is switched off again.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  const stop = () => {
    player.rest();
    setRunning(false);
  };
  const start = () => {
    steady.start(speedOf(choices), Date.now() / 1000);
    setRunning(true);
  };
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return;
      player.rest();
      setRunning(false);
    });
    return () => subscription.remove();
  }, [player]);

  const change = (changes: Partial<Choices>) => {
    const next = { ...choices, ...changes };
    setChoices(next);
    steady.change(speedOf(next));
    update({ metronome: next }).then(() => setProblem(null), (error: unknown) => setProblem(notSaved(error)));
  };

  const { beats } = TIME_SIGNATURES[choices.timeSignature];
  const button = <Button label={running ? 'Stop' : 'Start'} icon={running ? 'stop' : 'play'} kind="main" onPress={running ? stop : start} />;
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 24 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }, aside && styles.pageAside]}>
      <Stack.Screen options={{ title: 'Metronome' }} />
      <View style={[styles.column, aside && styles.half]}>
        {problem && <Note kind="danger">{problem}</Note>}
        <View style={styles.lights}>{choices.light && <BeatLights lights={lights} beats={beats} size={34} width={300} />}</View>
        <SpeedChooser bpm={choices.bpm} onChange={(bpm) => change({ bpm })} onTap={stop} />
        {!aside && button}
      </View>
      <View style={[styles.column, aside && styles.half]}>
        {aside && button}
        <ChoiceRow
          label="Time signature"
          value={choices.timeSignature}
          onChange={(timeSignature) => change({ timeSignature })}
          options={(Object.keys(TIME_SIGNATURES) as Choices['timeSignature'][]).map((value) => ({ value, label: value }))}
        />
        <Note>{choices.timeSignature === '6/8' ? 'The BPM counts quarter notes. In 6/8, that is every second click.' : 'The BPM counts quarter notes, and each of them is a click.'}</Note>
        <View>
          <SoundAndLight value={choices} silent={silent} onChange={change} />
        </View>
      </View>
    </ScrollView>
  );
}

const useStyles = themed(() => ({
  page: { gap: 24, paddingTop: 12, width: '100%', maxWidth: 520, alignSelf: 'center' },
  pageAside: { flexDirection: 'row', maxWidth: 960, gap: 32 },
  column: { gap: 16 },
  half: { flex: 1 },
  lights: { height: 56, alignItems: 'center', justifyContent: 'center' },
}));
