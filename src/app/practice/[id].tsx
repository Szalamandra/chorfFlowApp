import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DisplaySheet } from '@/components/display-sheet';
import { Note } from '@/components/note';
import { Controls } from '@/components/practice/controls';
import { LengthSheet } from '@/components/practice/length-sheet';
import { PracticeSong, type PracticeHandle } from '@/components/practice/practice-song';
import { SongHead } from '@/components/song-head';
import { barSeconds, estimateLength, stepLength } from '@/practice/length';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import type { SongDoc } from '@/song/schema';
import { shownItems, showSong, TABS_IN_OWN_KEY, whyEmpty } from '@/song/shown';
import { hasTab } from '@/song/view';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';

export default function PracticeScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useSong(id);
  const [problem, setProblem] = useState<string | null>(null);
  // The browser can refuse, and then warns when it is switched off again.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  if (state.status !== 'ok') {
    return (
      <View style={styles.message}>
        <Stack.Screen options={{ title: '' }} />
        {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
      </View>
    );
  }
  const changeView = (view: SongViewPrefs) => {
    setState({ ...state, view });
    getStorage()
      .then(({ prefs }) => prefs.saveSongView(id, view))
      .then(() => setProblem(null), (error: unknown) => setProblem(`Not saved: ${error instanceof Error ? error.message : String(error)}`));
  };
  return <Practice key={id} song={state.song} view={state.view} problem={problem} onView={changeView} />;
}

type Props = { song: SongDoc; view: SongViewPrefs; problem: string | null; onView: (view: SongViewPrefs) => void };

function Practice({ song, view, problem, onView }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const { settings, update } = useSettings();
  const { chordNaming: naming, countdown } = settings;

  const text = useRef<PracticeHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [counting, setCounting] = useState(0);
  const [passed, setPassed] = useState(0);
  const [panel, setPanel] = useState<'display' | 'length' | null>(null);

  const { layers, transpose, instrument, practice } = view;
  const shown = useMemo(() => showSong(song, { layers, transpose, instrument }, naming), [song, layers, transpose, instrument, naming]);
  const items = shown.sections.flatMap(({ lines }) => shownItems(lines));
  const tabSeconds = items.reduce((sum, item) => sum + (item.kind === 'tab' ? barSeconds(item.tab, song.meta.bpm) : 0), 0);
  const length = practice.seconds ?? estimateLength(items.filter(({ kind }) => kind !== 'tab').length, tabSeconds);
  const empty = whyEmpty(song, shown, view);
  const setLength = (seconds: number | null) => onView({ ...view, practice: { ...practice, seconds } });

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

  return (
    <View style={[styles.page, { paddingLeft: 8 + left, paddingRight: 8 + right, paddingBottom: 12 + bottom }, aside && styles.pageAside]}>
      <Stack.Screen
        options={{
          title: song.meta.title,
          headerRight: () => (
            <Pressable accessibilityRole="button" style={styles.headerButton} onPress={() => setPanel('display')}>
              <Text style={styles.headerLabel}>Display</Text>
            </Pressable>
          ),
        }}
      />
      <View style={styles.text}>
        {problem && <Note kind="danger">{problem}</Note>}
        {empty ? (
          <View style={styles.empty}>
            <Note>{empty}</Note>
          </View>
        ) : (
          <PracticeSong
            ref={text}
            sections={shown.sections}
            head={
              <>
                <SongHead song={song} view={view} chords={shown.chords} naming={naming} hideTitle />
                {shown.tabsInOwnKey && <Note>{TABS_IN_OWN_KEY}</Note>}
              </>
            }
            naming={naming}
            fontSize={practice.fontSize}
            running={playing && counting === 0 && panel === null}
            length={length}
            onPassed={setPassed}
            onEnd={stop}
          />
        )}
        {counting > 0 && (
          <View pointerEvents="none" style={styles.count}>
            <Text accessibilityLiveRegion="assertive" style={styles.countLabel}>{counting}</Text>
          </View>
        )}
      </View>
      {!empty && (
        <Controls
          playing={playing}
          passed={passed}
          length={length}
          estimated={practice.seconds === null}
          aside={aside}
          onPlay={play}
          onToStart={toStart}
          onStep={(direction) => setLength(stepLength(length, direction))}
          onLength={() => setPanel('length')}
        />
      )}

      {panel === 'display' && (
        <DisplaySheet
          // The practice page has its own text size.
          view={{ ...view, fontSize: practice.fontSize }}
          onChange={(next) => onView({ ...next, fontSize: view.fontSize, practice: { ...practice, fontSize: next.fontSize } })}
          countdown={{ value: countdown, onChange: (next) => void update({ countdown: next }) }}
          tabs={hasTab(song)}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'length' && (
        <LengthSheet
          length={length}
          estimated={practice.seconds === null}
          onSave={(seconds) => {
            setLength(seconds);
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  message: { flex: 1, padding: 16 },
  page: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  pageAside: { flexDirection: 'row', gap: 16 },
  text: { flex: 1 },
  empty: { padding: 8 },
  // Low on the page, so that the first line can be read while it counts.
  count: { position: 'absolute', bottom: 12, right: 20 },
  countLabel: { color: c.accentText, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 44, width: 88, height: 88, lineHeight: 86, textAlign: 'center', fontSize: 46, fontWeight: '700' },
  headerButton: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  headerLabel: { color: c.accentText, fontSize: 16, fontWeight: '600' },
}));
