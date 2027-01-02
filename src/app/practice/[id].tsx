import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DisplaySheet } from '@/components/display-sheet';
import { HeaderButton, HeaderSwitch } from '@/components/header-button';
import { ClickBar } from '@/components/metronome/click-bar';
import { ClickSheet } from '@/components/metronome/click-sheet';
import { usePracticeClick } from '@/components/metronome/practice-click';
import { useMetronome } from '@/components/metronome/use-metronome';
import { Note } from '@/components/note';
import { Controls } from '@/components/practice/controls';
import { LengthSheet } from '@/components/practice/length-sheet';
import { PracticeSong, type PracticeHandle } from '@/components/practice/practice-song';
import { useRecording } from '@/components/practice/use-recording';
import { SongWaiting } from '@/components/problem';
import { SongHead } from '@/components/song-head';
import { findRecording } from '@/listen/files';
import { stepLength } from '@/practice/length';
import { songClock } from '@/practice/song-clock';
import { notSaved } from '@/problem';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { chordIdsOf } from '@/song/chords-of';
import { applyDetails } from '@/song/details';
import type { SongDoc } from '@/song/schema';
import { showSong, TABS_IN_OWN_KEY, whyEmpty } from '@/song/shown';
import { partsOf } from '@/song/view';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

export default function PracticeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useSong(id);
  const [problem, setProblem] = useState<string | null>(null);
  // The browser can refuse, and then warns when it is switched off again.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  if (state.status !== 'ok') return <SongWaiting title="" state={state} />;
  const changeView = (view: SongViewPrefs) => {
    setState({ ...state, view });
    getStorage()
      .then(({ prefs }) => prefs.saveSongView(id, view))
      .then(() => setProblem(null), (error: unknown) => setProblem(notSaved(error)));
  };
  const keepBpm = (bpm: number, view: SongViewPrefs) => {
    const song = applyDetails(state.song, { ...state.song.meta, bpm });
    getStorage()
      .then(async ({ songs, prefs }) => {
        await songs.save(song);
        await prefs.saveSongView(id, view);
      })
      .then(
        () => {
          setState({ ...state, song, view });
          setProblem(null);
        },
        (error: unknown) => setProblem(notSaved(error)),
      );
  };
  return <Practice key={id} song={state.song} view={state.view} problem={problem} onView={changeView} onBpm={keepBpm} />;
}

type Props = {
  song: SongDoc;
  view: SongViewPrefs;
  problem: string | null;
  onView: (view: SongViewPrefs) => void;
  /** Keeps a BPM in the song, together with a change of its view. */
  onBpm: (bpm: number, view: SongViewPrefs) => void;
};

function Practice({ song, view, problem, onView, onBpm }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const textScale = useTextScale();
  const { settings, update } = useSettings();
  const { chordNaming: naming, countdown, lights, repeats, metronome: choices } = settings;

  const text = useRef<PracticeHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [counting, setCounting] = useState(0);
  const [passed, setPassed] = useState(0);
  const [buttons, setButtons] = useState(0);
  const [panel, setPanel] = useState<'display' | 'length' | 'click' | null>(null);

  const { layers, transpose, instrument, inversions, notation, practice } = view;
  const shown = useMemo(() => showSong(song, { layers, transpose, instrument, inversions, notation }, naming), [song, layers, transpose, instrument, inversions, notation, naming]);
  const clock = useMemo(() => songClock(song, shown.sections, practice, repeats), [song, shown, practice, repeats]);
  const { length, estimated } = clock;
  const chordIds = useMemo(() => chordIdsOf(song), [song]);
  const show = useMemo(() => ({ bars: lights !== 'lines', chords: lights === 'chords' }), [lights]);
  const empty = whyEmpty(song, shown, view);
  const change = (changes: Partial<SongViewPrefs['practice']>) => onView({ ...view, practice: { ...practice, ...changes } });
  const setLength = (seconds: number | null) => change(clock.tapped === null ? { seconds } : { pace: seconds === null ? 1 : seconds / clock.tapped });

  const running = playing && counting === 0 && panel === null;
  const { bpm, timeSignature } = song.meta;
  const [recording, setRecording] = useState<string | null>(null);
  const [unplayable, setUnplayable] = useState(false);
  const fits = practice.timing?.recorded === true;
  useEffect(() => {
    if (!fits) return;
    let current = true;
    // Without it, the text still follows the times that were found in it.
    findRecording(song.id).then((file) => current && setRecording(file?.uri ?? null), () => {});
    return () => {
      current = false;
    };
  }, [song.id, fits]);
  const hasRecording = fits && recording !== null && !unplayable && empty === null;
  const sounds = hasRecording && practice.sound && clock.clock === 'taps';
  // The steady click would drift away from the recording.
  const clicks = practice.click && bpm !== undefined && empty === null && !sounds;
  // Only a song that follows its bars or its taps takes the click along when it gets slower.
  const speed = useMemo(() => ({ bpm: bpm ?? 100, timeSignature, pace: clock.pace }), [bpm, timeSignature, clock.pace]);
  const metronome = useMetronome(choices.sound);
  const click = usePracticeClick({ metronome, on: clicks, running, speed, clock: clock.clock, sections: shown.sections });

  const onUnplayable = useCallback(() => setUnplayable(true), []);
  const sound = useRecording({ sound: sounds ? recording : null, running, pace: clock.pace, onProblem: onUnplayable });

  const stop = () => {
    setPlaying(false);
    setCounting(0);
  };
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return;
      setPlaying(false);
      setCounting(0);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (counting === 0 || panel) return;
    const timer = setTimeout(() => setCounting(counting - 1), 1000);
    return () => clearTimeout(timer);
  }, [counting, panel]);

  // A letter of a title is about this wide. Where the title is cut off at the top, it also stands above the text.
  const titleFits = song.meta.title.length * 11 * Math.min(textScale, 1.3) <= width - buttons - 72;
  // A song with only bars knows its times already.
  const offersTaps = practice.timing === null && clock.clock !== 'bars' && !empty;
  const tapAlong = () => {
    stop();
    setPanel(null);
    router.push({ pathname: '/tapping/[id]', params: { id: song.id } });
  };
  const play = () => {
    if (playing) return stop();
    const from = text.current?.prepare();
    setPlaying(true);
    if (from === 'start') setCounting(countdown);
  };
  const toStart = () => {
    text.current?.toStart();
    if (playing) setCounting(countdown);
  };

  const bar = clicks && (
    <ClickBar lights={metronome.lights} speed={speed} light={choices.light} drifts={clock.clock === 'taps'} aside={aside} onPress={() => setPanel('click')} />
  );
  return (
    <View style={[styles.page, { paddingLeft: 8 + left, paddingRight: 8 + right, paddingBottom: 12 + bottom }, aside && styles.pageAside]}>
      <Stack.Screen
        options={{
          title: song.meta.title,
          // Android shortens a long title by itself. The browser preview only leaves room for one button.
          ...(Platform.OS === 'web' && { headerTitleStyle: { fontWeight: '700', maxWidth: width - buttons - 72 } as object }),
          headerRight: () => (
            <View style={styles.header} onLayout={({ nativeEvent }) => setButtons(nativeEvent.layout.width)}>
              {offersTaps && <HeaderButton label="Tap along" onPress={tapAlong} />}
              {clock.hasRepeats && (
                <HeaderSwitch icon={clock.repeats ? 'repeat' : 'noRepeat'} label="Go back for repeats" on={clock.repeats} onPress={() => change({ repeats: !clock.repeats })} />
              )}
              {hasRecording && <HeaderSwitch icon="recording" label="Recording" on={sounds} onPress={() => change(sounds ? { sound: false } : { sound: true, follow: true })} />}
              {!empty && !sounds && (
                <HeaderSwitch icon="metronome" label="Metronome" on={clicks} onPress={() => (bpm === undefined ? setPanel('click') : change({ click: !practice.click }))} />
              )}
              <HeaderButton label="Display" onPress={() => setPanel('display')} />
            </View>
          ),
        }}
      />
      <View style={styles.text}>
        {problem && <Note kind="danger">{problem}</Note>}
        {unplayable && <Note kind="danger">The recording of this song can’t be played. The text goes on without it.</Note>}
        {!aside && bar}
        {empty ? (
          <View style={styles.empty}>
            <Note>{empty}</Note>
          </View>
        ) : (
          <PracticeSong
            ref={text}
            sections={shown.sections}
            bpm={song.meta.bpm}
            head={
              <>
                <SongHead song={song} view={view} shown={shown} naming={naming} hideTitle={titleFits} />
                {shown.tabsInOwnKey && <Note>{TABS_IN_OWN_KEY}</Note>}
                {sounds && transpose !== 0 && <Note>The recording is in its own key, and these chords are transposed.</Note>}
              </>
            }
            naming={naming}
            fontSize={practice.fontSize * textScale}
            running={running}
            clock={clock}
            show={show}
            chordIds={chordIds}
            link={sounds ? sound : click}
            onPassed={setPassed}
            onEnd={stop}
          />
        )}
        {counting > 0 && (
          <View pointerEvents="none" style={styles.count}>
            <Text allowFontScaling={false} accessibilityLiveRegion="assertive" style={styles.countLabel}>{counting}</Text>
          </View>
        )}
      </View>
      {!empty && (
        <View style={aside && styles.side}>
          {aside && bar}
          <Controls
            playing={playing}
            passed={passed}
            length={length}
            estimated={estimated}
            aside={aside}
            onPlay={play}
            onToStart={toStart}
            onStep={(direction) => setLength(stepLength(length, direction))}
            onLength={() => setPanel('length')}
          />
        </View>
      )}

      {panel === 'display' && (
        <DisplaySheet
          // The practice page has its own text size.
          view={{ ...view, fontSize: practice.fontSize }}
          onChange={(next) => onView({ ...next, fontSize: view.fontSize, practice: { ...practice, fontSize: next.fontSize } })}
          countdown={{ value: countdown, onChange: (next) => void update({ countdown: next }) }}
          parts={partsOf(song)}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'click' && (
        <ClickSheet
          bpm={bpm}
          timeSignature={timeSignature}
          clock={clock}
          metronome={metronome}
          choices={choices}
          onChoices={(next) => void update({ metronome: next })}
          onKeep={(kept) => {
            onBpm(kept, { ...view, practice: { ...practice, click: true, seconds: clock.clock === 'bars' ? null : practice.seconds } });
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'length' && (
        <LengthSheet
          clock={clock}
          hasTaps={practice.timing !== null}
          onSave={(seconds) => {
            setLength(seconds);
            setPanel(null);
          }}
          onFollow={(follow) => {
            change({ follow });
            setPanel(null);
          }}
          onTapAlong={tapAlong}
          onClose={() => setPanel(null)}
        />
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  pageAside: { flexDirection: 'row', gap: 16 },
  side: { justifyContent: 'center', gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
  empty: { padding: 8 },
  // Low on the page, so that the first line can be read while it counts.
  count: { position: 'absolute', bottom: 12, right: 20 },
  countLabel: { color: c.accentText, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 44, width: 88, height: 88, lineHeight: 86, textAlign: 'center', fontSize: 46, fontWeight: '700' },
}));
