import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FixedText } from '@/components/fixed-text';
import { LeaveQuestion } from '@/components/leave-question';
import { Note } from '@/components/note';
import { TapSong } from '@/components/practice/tap-song';
import { SongWaiting } from '@/components/problem';
import { formatLength } from '@/practice/length';
import { barsOf, lineOrder, linesOf, songStops } from '@/practice/song-clock';
import { expectedStep, finishTaps, keepRest, stepsOf, tapsBefore, tapSteps, type Done, type Step } from '@/practice/taps';
import { tappedShares, type Timing } from '@/practice/timeline';
import { notSaved } from '@/problem';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { chordIdsOf, chordTaps } from '@/song/chords-of';
import type { SongDoc } from '@/song/schema';
import { shownItems, showSong, whyEmpty } from '@/song/shown';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

export default function TappingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state] = useSong(id);
  // The browser can refuse, and then warns when it is switched off again.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  if (state.status !== 'ok') return <SongWaiting title="Tap along" state={state} />;
  return <Tapping key={id} song={state.song} view={state.view} />;
}

type State = {
  phase: 'ready' | 'tapping' | 'done';
  /** Where the correction of an old time began, or 0 for a song from its start. */
  start: number;
  done: Done[];
  /** The result, once the song has ended or the rest was kept. */
  timing: Timing | null;
};
type Action =
  | { do: 'begin'; start: number; done: Done[] }
  /** Without a step, it is the one that is expected. */
  | { do: 'tap'; at: number; step?: number }
  | { do: 'end'; at: number }
  | { do: 'keep' }
  | { do: 'back' }
  | { do: 'again' };

const READY: State = { phase: 'ready', start: 0, done: [], timing: null };

/** What tapping does. Every change follows from the state before it, so that quick taps can't get lost. */
const reducer = (steps: readonly Step[], old: Timing | null) => {
  const next = ({ start, done }: State) => expectedStep(steps, [...stepsOf(steps, old && start > 0 ? tapsBefore(old.taps, start) : []), ...done.map(({ step }) => step)]);
  const change = (state: State, action: Action): State => {
    const { phase, start, done } = state;
    const session = { steps, old: start > 0 ? old : null, start, done };
    if (action.do === 'begin') return { ...READY, phase: 'tapping', start: action.start, done: action.done };
    if (action.do === 'again') return READY;
    if (action.do === 'back') return phase === 'done' ? { ...state, phase: 'tapping', timing: null } : { ...state, done: done.slice(0, -1) };
    if (phase !== 'tapping') return state;
    if (action.do === 'keep') return session.old ? { ...state, phase: 'done', timing: keepRest({ ...session, old: session.old }) } : state;
    const at = Math.max(start, done.at(-1)?.at ?? 0, Math.round(action.at * 1000) / 1000);
    const step = action.do === 'tap' ? (action.step ?? next(state)) : steps.length;
    if (step < steps.length) return { ...state, done: [...done, { step, at }] };
    return done.length === 0 ? state : { ...state, phase: 'done', timing: finishTaps(session, at) };
  };
  return { next, change };
};

const COUNTS = ['', '', ', the second time', ', the third time'];

function Tapping({ song, view }: { song: SongDoc; view: SongViewPrefs }) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const textScale = useTextScale();
  const { settings } = useSettings();
  const { chordNaming: naming, lights } = settings;
  const { layers, transpose, instrument, practice } = view;
  const old = practice.timing;

  const shown = useMemo(() => showSong(song, { layers, transpose, instrument }, naming), [song, layers, transpose, instrument, naming]);
  const chordIds = useMemo(() => chordIdsOf(song), [song]);
  const withChords = lights === 'chords' && layers.chords;
  const { steps, names, parts, starts } = useMemo(() => {
    const items = shown.sections.map(({ lines }) => shownItems(lines));
    const taps = chordTaps(song);
    const all = tapSteps(items.map((section) => section.map((item) => ({ id: linesOf(item)[0] ?? item.id, chords: (withChords && item.kind === 'words' && taps.get(item.id)) || [] }))));
    // The names as they are on the screen.
    const byId = new Map(shown.sections.flatMap(({ lines }) => lines.flatMap((line) => ('chords' in line ? line.chords.map(({ name }, i) => [chordIds.get(line.id)?.[i] ?? '', name] as const) : []))));
    const stops = songStops(items.flat(), song.meta.bpm);
    const times = old ? tappedShares(stops, lineOrder(song), old).map(({ stop, from }) => ({ line: stops[stop]?.lines[0], at: from })) : [];
    const bars = new Set(items.flat().flatMap((item) => (barsOf(item) ? [item.id] : [])));
    return { steps: all, names: byId, parts: bars, starts: times };
  }, [song, shown, old, withChords, chordIds]);

  const { next, change } = useMemo(() => reducer(steps, old), [steps, old]);
  const [state, dispatch] = useReducer(change, READY);
  const { phase, start, done, timing } = state;
  /** The number in `starts` where a correction begins. */
  const [from, setFrom] = useState<number | null>(null);
  const chosen = from === null ? undefined : starts[from];
  const chosenStep = steps.findIndex(({ line, begins }) => begins && line === chosen?.line);
  /** When the clock was at 0. */
  const zero = useRef(0);
  const at = (touched: number) => (touched - zero.current) / 1000;

  const expected = phase === 'ready' && chosen ? chosenStep : next(state);
  const step = phase === 'done' ? undefined : steps[expected];
  const playing = steps[done.at(-1)?.step ?? -1]?.line ?? null;
  const correcting = start > 0;

  const begin = (touched: number) => {
    const startAt = chosen && chosenStep >= 0 ? chosen.at : 0;
    zero.current = touched - startAt * 1000;
    dispatch({ do: 'begin', start: startAt, done: startAt > 0 ? [{ step: chosenStep, at: startAt }] : [] });
  };
  const onLine = (line: string, touched: number) => {
    if (phase === 'tapping') {
      const tapped = steps.findIndex((one) => one.begins && one.line === line);
      if (tapped >= 0) dispatch({ do: 'tap', at: at(touched), step: tapped });
    }
    if (phase !== 'ready') return;
    // Tapping a line again goes to the next time that it is played, and then back to the start of the song.
    const passes = starts.flatMap((one, i) => (one.line === line ? [i] : []));
    setFrom(passes[passes.indexOf(from ?? -1) + 1] ?? null);
  };

  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Leaving waits until the page knows that everything is saved, so it doesn't ask about unsaved times.
  useEffect(() => {
    if (!saved) return;
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/practice/[id]', params: { id: song.id } });
  }, [saved, song.id]);
  const save = () => {
    getStorage()
      .then(({ prefs }) => prefs.saveSongView(song.id, { ...view, practice: { ...practice, timing, follow: true, pace: correcting ? practice.pace : 1 } }))
      .then(() => setSaved(true), (error: unknown) => setProblem(notSaved(error)));
  };

  const empty = whyEmpty(song, shown, view);
  if (empty)
    return (
      <View style={styles.page}>
        <Stack.Screen options={{ title: 'Tap along' }} />
        <Note>{empty}</Note>
      </View>
    );

  const count = starts.slice(0, (from ?? -1) + 1).filter(({ line }) => line === chosen?.line).length;
  const where = chosen && `${formatLength(chosen.at)}${COUNTS[count] ?? `, time ${count}`}`;
  const label = () => {
    if (!step) return 'Song ends';
    if (!step.begins) return names.get(step.chord ?? '') ?? 'Next chord';
    // They need one tap for all their rows.
    return parts.has(step.line) ? 'Bars begin' : 'Next line';
  };
  return (
    <View style={[styles.page, { paddingLeft: 8 + left, paddingRight: 8 + right, paddingBottom: 12 + bottom }, aside && styles.pageAside]}>
      <Stack.Screen options={{ title: 'Tap along' }} />
      <TapSong
        sections={shown.sections}
        bpm={song.meta.bpm}
        head={<Text style={styles.title}>{song.meta.title}</Text>}
        fontSize={practice.fontSize * textScale}
        naming={naming}
        chordIds={chordIds}
        next={step?.line ?? null}
        nextChord={step?.chord ?? null}
        playing={phase === 'tapping' ? playing : null}
        onLine={onLine}
      />
      <View style={[styles.controls, aside && styles.controlsAside]}>
        {problem && <Note kind="danger">{problem}</Note>}
        {phase === 'ready' && (
          <>
            <Note>
              {chosen
                ? `Everything before this line stays. Tap the button when the line begins, at ${where}.`
                : `Play the song anywhere, or sing it. Tap Start when it begins, and then each time the next line${withChords ? ' or chord' : ''} begins.${old ? ' To correct a part, tap the line where it begins.' : ''}`}
            </Note>
            <TapButton label={chosen ? 'Start at this line' : 'Start'} onTap={begin} />
          </>
        )}
        {phase === 'tapping' && (
          <>
            {!aside && <Note>If a line is sung again, tap it in the text when it begins.</Note>}
            <TapButton
              label={label()}
              hint={step && !step.begins ? 'Next chord' : undefined}
              clock={() => at(performance.now())}
              onTap={(touched) => dispatch({ do: 'tap', at: at(touched) })}
            />
            <View style={styles.row}>
              <Button small label="One tap back" disabled={done.length <= (correcting ? 1 : 0)} onPress={() => dispatch({ do: 'back' })} />
              {correcting && <Button small label="Keep the rest" disabled={done.length === 0} onPress={() => dispatch({ do: 'keep' })} />}
              {step && <Button small label="Song ends" disabled={done.length === 0} onPress={() => dispatch({ do: 'end', at: at(performance.now()) })} />}
            </View>
          </>
        )}
        {phase === 'done' && timing && (
          <>
            <Note>{`The song takes ${formatLength(timing.end)}. Practice will follow your taps.`}</Note>
            <Button label="Save" kind="main" onPress={save} />
            <View style={styles.row}>
              <Button small label="One tap back" onPress={() => dispatch({ do: 'back' })} />
              <Button small label="Do it again" onPress={() => dispatch({ do: 'again' })} />
            </View>
          </>
        )}
      </View>
      <LeaveQuestion unsaved={!saved && done.length > 0} message="Your taps will be lost." stay="Stay here" leave="Leave" />
    </View>
  );
}

type TapButtonProps = {
  label: string;
  hint?: string | undefined;
  /** Gives the seconds to show while the clock runs. */
  clock?: () => number;
  /** Gets the time when the finger touched the button. */
  onTap: (touched: number) => void;
};

/** A large button that counts from the moment it is touched, and not when the finger leaves it. */
function TapButton({ label, hint, clock, onTap }: TapButtonProps) {
  const styles = useStyles();
  const touched = useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${hint}, ${label}` : label}
      onPressIn={({ nativeEvent: { timestamp } }) => {
        touched.current = true;
        const now = performance.now();
        // The touch knows its own time, by the same clock. A busy phone can notice it a little later.
        onTap(timestamp <= now && now - timestamp < 1000 ? timestamp : now);
      }}
      // A screen reader presses the button without touching it.
      onPress={() => {
        if (!touched.current) onTap(performance.now());
        touched.current = false;
      }}
      style={({ pressed }) => [styles.tap, pressed && styles.tapPressed]}>
      <FixedText style={styles.tapLabel}>{label}</FixedText>
      {clock && <Seconds clock={clock} />}
    </Pressable>
  );
}

function Seconds({ clock }: { clock: () => number }) {
  const styles = useStyles();
  const latest = useRef(clock);
  useEffect(() => {
    latest.current = clock;
  });
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(latest.current())), 200);
    return () => clearInterval(timer);
  }, []);
  return <FixedText style={styles.tapTime}>{formatLength(now)}</FixedText>;
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  pageAside: { flexDirection: 'row', gap: 16 },
  title: { color: c.text, fontSize: 21, fontWeight: '700', paddingBottom: 8 },
  controls: { gap: 10, paddingTop: 10, paddingHorizontal: 8 },
  controlsAside: { width: 300, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  tap: { minHeight: 104, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 20px ${c.glow}` },
  tapPressed: { backgroundColor: c.accentPressed },
  tapLabel: { color: c.onAccent, fontSize: 24, fontWeight: '700' },
  tapTime: { color: c.onAccent, fontSize: 16, fontVariant: ['tabular-nums'] },
}));
