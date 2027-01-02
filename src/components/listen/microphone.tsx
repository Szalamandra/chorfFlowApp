import { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { MOST_SECONDS } from '@/listen/find';
import { judge, LEVEL_MS, LEVELS, levelShare } from '@/listen/level';
import type { Recorder } from '@/listen/recorder';
import { formatLength } from '@/practice/length';
import { messageOf } from '@/problem';
import { themed } from '@/theme';

import { Button } from '../button';
import { FixedText } from '../fixed-text';
import { Note } from '../note';

export type Recorded = { uri: string; seconds: number };

type Props = {
  /** It already may listen. */
  recorder: Recorder;
  /** `isDone` is false when the recording was cut off, so that the user decides what happens with it. */
  onEnd: (recorded: Recorded | null, isDone: boolean) => void;
  onProblem: (text: string) => void;
};

/** Records with the microphone from the moment it is shown, until Done is pressed or the app goes to the background. */
export function Microphone({ recorder, onEnd, onProblem }: Props) {
  const styles = useStyles();
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const end = useRef<(isDone: boolean) => void>(() => {});
  const report = useRef({ onEnd, onProblem });

  useEffect(() => {
    report.current = { onEnd, onProblem };
  });

  useEffect(() => {
    let running = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const release = () => {
      running = false;
      clearInterval(timer);
      background.remove();
    };
    const finish = (isDone: boolean) => {
      if (!running) return;
      release();
      recorder.stop().then(
        (recorded) => report.current.onEnd(recorded, isDone),
        (error: unknown) => report.current.onProblem(messageOf(error)),
      );
    };
    end.current = finish;
    const background = AppState.addEventListener('change', (state) => {
      if (state === 'background') finish(false);
    });
    recorder.start(MOST_SECONDS, () => finish(false)).then(
      () => {
        if (!running) return void recorder.stop();
        const since = performance.now();
        timer = setInterval(() => {
          setLevels((all) => [...all, recorder.level()].slice(-LEVELS));
          setSeconds((performance.now() - since) / 1000);
        }, LEVEL_MS);
      },
      (error: unknown) => {
        release();
        report.current.onProblem(`The microphone could not be used. Details: ${messageOf(error)}`);
      },
    );
    return () => {
      if (!running) return;
      release();
      void recorder.stop();
    };
  }, [recorder]);

  const verdict = judge(levels);
  const share = levelShare(levels.at(-1) ?? 0);
  return (
    <View style={styles.page}>
      <Text style={styles.heading}>Listening</Text>
      <FixedText style={styles.time}>{formatLength(seconds)}</FixedText>
      <View accessibilityRole="progressbar" accessibilityLabel="How loud it is" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={styles.track}>
        <View style={[styles.bar, { width: `${Math.round(share * 100)}%` }, verdict === 'loud' && styles.loud]} />
      </View>
      <Note kind={verdict === 'fine' ? undefined : 'warning'}>
        {verdict === 'loud'
          ? 'It is too loud. Put the phone further away from the music.'
          : verdict === 'quiet'
            ? 'Nothing is heard. Put the phone closer to the music, and check that nothing covers the microphone.'
            : 'Play the song from its beginning to its end, with the phone near the music. Keep this page open.'}
      </Note>
      <Button label="Done" kind="main" onPress={() => end.current(true)} />
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { gap: 14, paddingTop: 24 },
  heading: { color: c.text, fontSize: 18, fontWeight: '700' },
  time: { color: c.accentText, fontSize: 44, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: c.surfaceRaised },
  bar: { height: 14, borderRadius: 7, backgroundColor: c.accent },
  loud: { backgroundColor: c.error },
}));
