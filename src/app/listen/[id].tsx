import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DraftPage } from '@/components/listen/draft-page';
import { Microphone, type Recorded } from '@/components/listen/microphone';
import { WordFile } from '@/components/listen/word-file';
import { LeaveQuestion } from '@/components/leave-question';
import { Note } from '@/components/note';
import { SongWaiting } from '@/components/problem';
import { Sheet } from '@/components/sheet';
import { chooseFile, deleteRecording, dropNewRecording, findRecording, findWordFile, type SoundFile } from '@/listen/files';
import { findInRecording, MOST_SECONDS, type Found } from '@/listen/find';
import { createPlayer } from '@/listen/player';
import { createRecorder, type Recorder } from '@/listen/recorder';
import { wordsOf } from '@/listen/words';
import { formatLength } from '@/practice/length';
import { messageOf } from '@/problem';
import type { SongViewPrefs } from '@/settings/prefs';
import type { SongDoc } from '@/song/schema';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

const TITLE = 'Chords from a recording';

export default function ListenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, song } = useOpenSong(id);
  // The browser can refuse, and then warns when it is switched off again.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  if (song && state.status === 'ok') return <Listen key={id} song={song} view={state.view} />;
  return <SongWaiting title={TITLE} state={state} />;
}

/** Opens a recording only to find out whether it can be played, and how long it is. */
async function checkLength(sound: string): Promise<string | null> {
  const player = createPlayer(() => {});
  try {
    const seconds = await player.open(sound);
    return seconds > MOST_SECONDS ? 'This recording is longer than 15 minutes.' : null;
  } catch {
    return 'This file can’t be played. MP3, M4A, WAV, OGG and FLAC work on most phones.';
  } finally {
    player.close();
  }
}

/** Shorter recordings hold no chords worth finding. */
const LEAST_SECONDS = 5;

type Work = { share: number; stop: () => void };

function Listen({ song, view }: { song: SongDoc; view: SongViewPrefs }) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const [found, setFound] = useState<Found | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** While the microphone is on. */
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const [refused, setRefused] = useState(false);
  /** The recording that belongs to the song already. */
  const [kept, setKept] = useState<SoundFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  /** The file for the words is being copied, so a recording has to wait for it. */
  const [copying, setCopying] = useState(false);
  const hasWords = song.sections.some(({ blocks }) => blocks.some((block) => block.type === 'lyric' && wordsOf(block.text).length > 0));

  useEffect(() => {
    let current = true;
    Promise.all([findRecording(song.id), findWordFile()]).then(
      ([recording, file]) => {
        if (!current) return;
        setKept(recording);
        setWords(file);
      },
      (error: unknown) => {
        if (current) setProblem(messageOf(error));
      },
    );
    return () => {
      current = false;
    };
  }, [song.id]);

  const running = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      running.current?.abort();
      dropNewRecording();
    },
    [],
  );

  const find = async (sound: string) => {
    const control = new AbortController();
    running.current = control;
    setProblem(null);
    setWork({ share: 0, stop: () => control.abort() });
    try {
      const refused = await checkLength(sound);
      if (refused) return setProblem(refused);
      const result = await findInRecording(song, sound, words, (share) => setWork((now) => now && { ...now, share }), control.signal);
      if (result.spans.length === 0) return setProblem('No chords were heard in this recording. Singing without an instrument has none.');
      if (!control.signal.aborted) setFound(result);
    } catch (error) {
      if (!control.signal.aborted) setProblem(`The recording could not be read. Details: ${messageOf(error)}`);
    } finally {
      setWork(null);
    }
  };
  const choose = () => {
    chooseFile().then(
      (file) => {
        if (file) void find(file.uri);
      },
      (error: unknown) => setProblem(messageOf(error)),
    );
  };

  const listen = async () => {
    setProblem(null);
    setRefused(false);
    try {
      const next = createRecorder();
      const answer = await next.allowed();
      if (answer === 'yes') {
        setRecorded(null);
        setRecorder(next);
      } else {
        setRefused(answer === 'never');
        setProblem('Without the microphone, the app can’t listen. You can choose a file instead.');
      }
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  const onRecorded = (next: Recorded | null, isDone: boolean) => {
    setRecorder(null);
    if (!next || next.seconds < LEAST_SECONDS) return setProblem('This recording is too short to find chords in it.');
    setRecorded(next);
    if (isDone) void find(next.uri);
  };

  if (found) return <DraftPage song={song} view={view} found={found} onAgain={() => setFound(null)} />;
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 16 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen options={{ title: TITLE }} />
      {!hasWords ? (
        <>
          <Note>This song has no words yet. Write or paste them first, then the app can put the chords above them.</Note>
          <Button label="Write the words" kind="main" onPress={() => router.replace({ pathname: '/edit/[id]', params: { id: song.id } })} />
        </>
      ) : recorder ? (
        <Microphone
          recorder={recorder}
          onEnd={onRecorded}
          onProblem={(text) => {
            setRecorder(null);
            setProblem(text);
          }}
        />
      ) : work ? (
        <Working {...work} words={words !== null} />
      ) : (
        <>
          <Note>Open a recording of this song, or let the app listen while it plays. The app finds the chords in it and puts them above your words. It works on this phone, without internet, and nothing changes before you say so.</Note>
          {problem && <Note kind="danger">{problem}</Note>}
          {refused && <Button label="Open the settings of the app" onPress={() => void Linking.openSettings()} />}
          {recorded && (
            <View style={styles.kept}>
              <Text style={styles.heading}>What was just recorded</Text>
              <Note>{`${formatLength(recorded.seconds)}. It isn’t saved yet.`}</Note>
              <Button label="Find the chords" kind="main" disabled={copying} onPress={() => void find(recorded.uri)} />
            </View>
          )}
          <Button label="Choose a file" kind={recorded ? undefined : 'main'} disabled={copying} onPress={choose} />
          <Button label={recorded ? 'Listen again' : 'Listen'} disabled={copying} onPress={() => void listen()} />
          {kept && (
            <View style={styles.kept}>
              <Text style={styles.heading}>The recording of this song</Text>
              <Note>{`${(kept.size / 1e6).toFixed(1)} MB, kept in the app.`}</Note>
              <Button label="Find the chords again" disabled={copying} onPress={() => void find(kept.uri)} />
              <Button label="Delete the recording" kind="danger" onPress={() => setDeleting(true)} />
            </View>
          )}
          <WordFile file={words} onChange={setWords} busy={copying} onBusy={setCopying} />
        </>
      )}
      {deleting && (
        <Sheet title="Delete the recording?" message="The song keeps its chords and their times, but the recording no longer plays with it." onClose={() => setDeleting(false)}>
          <Button
            label="Delete it"
            kind="danger"
            onPress={() => {
              setDeleting(false);
              deleteRecording(song.id).then(() => setKept(null), (error: unknown) => setProblem(messageOf(error)));
            }}
          />
          <Button label="Keep it" onPress={() => setDeleting(false)} />
        </Sheet>
      )}
      <LeaveQuestion unsaved={recorder !== null || recorded !== null} message="What was recorded will be lost. The song stays as it is." stay="Stay here" leave="Leave" />
    </ScrollView>
  );
}

function Working({ share, stop, words }: Work & { words: boolean }) {
  const styles = useStyles();
  const percent = Math.floor(share * 100);
  return (
    <View style={styles.working}>
      <Text style={styles.heading}>{words ? 'Listening for the chords and your words' : 'Listening for the chords'}</Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={styles.track}>
        <View style={[styles.bar, { width: `${percent}%` }]} />
      </View>
      <Note>{`${percent}%. ${words ? 'This can take several minutes. ' : ''}Keep this page open.`}</Note>
      <Button label="Stop" onPress={stop} />
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 16, paddingTop: 16 },
  heading: { color: c.text, fontSize: 18, fontWeight: '700' },
  kept: { gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  working: { gap: 14, paddingTop: 24 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.surfaceRaised },
  bar: { height: 10, borderRadius: 5, backgroundColor: c.accent },
}));
