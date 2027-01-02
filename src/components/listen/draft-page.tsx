import { randomUUID } from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chordNamer, playedKey, simplify, suggestKey } from '@/listen/chords';
import { removeTime, setLine } from '@/listen/correct';
import { keepRecording } from '@/listen/files';
import type { Found } from '@/listen/find';
import { singable, type Sung } from '@/listen/lines';
import { makeDraft } from '@/listen/place';
import { formatChord, formatKey } from '@/music/chord';
import { formatLength } from '@/practice/length';
import { messageOf } from '@/problem';
import { DEFAULT_VIEW, type SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { chordIdsOf } from '@/song/chords-of';
import type { SongDoc } from '@/song/schema';
import { showSong } from '@/song/shown';
import { openSong } from '@/storage/editor';
import { getStorage } from '@/storage/expo-database';
import { themed, useColors } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

import { Button } from '../button';
import { ChoiceRow } from '../choice-row';
import { FixedText } from '../fixed-text';
import { HeaderButton } from '../header-button';
import { Icon } from '../icon';
import { LeaveQuestion } from '../leave-question';
import { Note } from '../note';
import { TapSong } from '../practice/tap-song';
import { SwitchRow } from '../setting-rows';
import { Sheet } from '../sheet';
import { usePlayer } from './use-player';

type Props = { song: SongDoc; view: SongViewPrefs; found: Found; onAgain: () => void };

/** The song with the chords that were found, before they are written into it. */
export function DraftPage({ song, view, found, onAgain }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const textScale = useTextScale();
  const { chordNaming: naming } = useSettings().settings;
  const { onAccent, glow, text } = useColors();

  const { spans, seconds, sound } = found;
  /** Every version of the times, the last one is the current. */
  const [versions, setVersions] = useState<Sung[][]>([found.sung]);
  const sung = versions.at(-1) ?? found.sung;
  const [tapping, setTapping] = useState<'listen' | 'set'>(found.withWords ? 'listen' : 'set');
  const [simple, setSimple] = useState(true);
  const hadChords = song.sections.some(({ blocks }) => blocks.some((block) => block.type === 'lyric' && block.text.trim() !== '' && block.chords.length > 0));
  const [replace, setReplace] = useState(false);
  const suggested = useMemo(() => {
    const key = song.meta.key ? null : suggestKey(spans);
    return key && playedKey(key, song.meta.capo);
  }, [song.meta, spans]);
  const [withKey, setWithKey] = useState(true);
  const key = withKey ? (suggested ?? undefined) : undefined;
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const draft = useMemo(() => makeDraft(song, sung, spans, seconds, { simple, replace, key }, randomUUID), [song, sung, spans, seconds, simple, replace, key]);
  const shown = useMemo(
    () => showSong(draft.song, { layers: { ...DEFAULT_VIEW.layers, diagrams: false }, transpose: 0, instrument: 'guitar', inversions: DEFAULT_VIEW.inversions, notation: DEFAULT_VIEW.notation, everyPart: true }, naming),
    [draft, naming],
  );
  const chordIds = useMemo(() => chordIdsOf(draft.song), [draft]);
  /** Without the file for the words, only the lines that were passed over are marked, and not all that are still to come. */
  const passed = useMemo(() => {
    const order = singable(song).map(({ id }) => id);
    return new Set(order.slice(0, Math.max(-1, ...sung.map((one) => order.indexOf(one.line))) + 1));
  }, [song, sung]);
  const marks = useMemo(
    () =>
      new Map([
        ...draft.missing.filter((line) => found.withWords || passed.has(line)).map((line) => [line, found.withWords ? 'Not found in the recording' : 'No time yet'] as const),
        ...draft.spread.map((line) => [line, 'Check where the chords stand'] as const),
        ...draft.unsure.map((line) => [line, 'Check when this line begins'] as const),
      ]),
    [draft, found.withWords, passed],
  );

  const player = usePlayer(sound, () => setProblem('This recording can’t be played.'));
  const { time, playing } = player;
  const { taps } = draft.timing;
  const now = taps.findLastIndex(({ at, line }) => line !== undefined && at <= time);
  const line = taps[now]?.line ?? null;
  const chord = taps.slice(Math.max(0, now)).findLast(({ at }) => at <= time)?.chord ?? null;
  const names = useMemo(() => {
    const nameOf = chordNamer(song, song.meta.key ?? key);
    return (simple ? simplify(spans) : spans).map((span) => ({ from: span.from, to: span.to, name: formatChord(nameOf(span), naming) }));
  }, [song, spans, simple, key, naming]);
  const sounding = names.find(({ from, to }) => from <= time && time < to);
  const following = names.find(({ from }) => from > time);

  /** Parts without words have no times of their own. */
  const canBeSet = useMemo(() => new Set(singable(song).map(({ id }) => id)), [song]);
  const change = (next: Sung[]) => setVersions([...versions, next]);
  const current = sung.findLastIndex(({ from }) => from <= time);
  const onLine = (tapped: string, touched: number) => {
    if (tapping === 'set' && canBeSet.has(tapped)) return change(setLine(sung, tapped, player.timeAt(touched)));
    const times = taps.filter((tap) => tap.line === tapped);
    const closest = times.toSorted((a, b) => Math.abs(a.at - time) - Math.abs(b.at - time))[0];
    if (closest) player.seek(closest.at);
  };

  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  // Leaving waits until the page knows that everything is saved, so it doesn't ask about an unused draft.
  useEffect(() => {
    if (saved) router.dismissTo({ pathname: '/song/[id]', params: { id: song.id } });
  }, [saved, song.id]);
  const use = async () => {
    setSaving(true);
    try {
      await keepRecording(song.id, sound);
      openSong.change(() => draft.song);
      await openSong.flush();
      const failure = openSong.store.getState().problem;
      if (failure) throw new Error(failure);
      const { prefs } = await getStorage();
      await prefs.saveSongView(song.id, { ...view, practice: { ...view.practice, timing: draft.timing, follow: true, pace: 1 } });
      setSaved(true);
    } catch (error) {
      setProblem(messageOf(error));
      setSaving(false);
    }
  };

  // On an upright phone, the song gets the room of these while it plays. The buttons for playing stay where they are.
  const calm = aside || !playing;
  const checks = draft.unsure.length + draft.missing.length + draft.spread.length;
  return (
    <View style={[styles.page, { paddingLeft: 8 + left, paddingRight: 8 + right, paddingBottom: 12 + bottom }, aside && styles.pageAside]}>
      <Stack.Screen options={{ title: 'Draft', headerRight: () => <HeaderButton label="Options" onPress={() => setOpen(true)} /> }} />
      <TapSong
        sections={shown.sections}
        bpm={song.meta.bpm}
        head={<Text style={styles.title}>{song.meta.title}</Text>}
        fontSize={view.practice.fontSize * textScale}
        naming={naming}
        chordIds={chordIds}
        next={line}
        nextChord={chord}
        playing={null}
        marks={marks}
        onLine={onLine}
      />
      <View style={[styles.controls, aside && styles.controlsAside]}>
        {problem && <Note kind="danger">{problem}</Note>}
        {calm && (
          <Note>
            {tapping === 'set'
              ? 'Play the recording, and tap each line at the moment when it begins.'
              : checks === 0
                ? 'Tap a line to hear it.'
                : `Tap a line to hear it. ${checks} ${checks === 1 ? 'line needs' : 'lines need'} a look.`}
          </Note>
        )}
        <View style={styles.row}>
          <ChoiceRow
            label="What a tap on a line does"
            hideLabel
            tight
            value={tapping}
            onChange={setTapping}
            options={[
              { value: 'listen', label: 'Listen' },
              { value: 'set', label: 'Set lines' },
            ]}
          />
          {tapping === 'set' && (
            <>
              <Button small label="Not sung here" disabled={current < 0} onPress={() => change(removeTime(sung, current))} />
              <Button small label="Back" hint="Take the last correction back" disabled={versions.length < 2} onPress={() => setVersions(versions.slice(0, -1))} />
            </>
          )}
        </View>
        {calm && <Button label={saving ? 'Saving' : 'Use these chords'} kind="main" disabled={saving || sung.length === 0} onPress={() => void use()} />}
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to the start" onPress={() => player.seek(0)} style={styles.round}>
            <Icon name="toStart" size={24} color={text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={player.toggle} style={[styles.play, { boxShadow: `0 0 20px ${glow}` }]}>
            <Icon name={playing ? 'pause' : 'play'} size={32} color={onAccent} />
          </Pressable>
          <View style={styles.now}>
            <FixedText style={styles.chord}>{sounding?.name ?? '–'}</FixedText>
            <FixedText style={styles.small}>{following ? `then ${following.name}` : ' '}</FixedText>
          </View>
          <FixedText style={styles.time}>{`${formatLength(time)} of ${formatLength(seconds)}`}</FixedText>
        </View>
      </View>
      {open && (
        <Sheet title="Options" onClose={() => setOpen(false)}>
          <SwitchRow label="Simple chords (C, Am, G7)" value={simple} onChange={setSimple} />
          {suggested && <SwitchRow label={`Write the key ${formatKey(suggested, naming)} into the song`} value={withKey} onChange={setWithKey} />}
          {hadChords && <SwitchRow label="Replace the chords" value={replace} onChange={setReplace} />}
          {hadChords && !replace && <Note>Lines that already have chords keep them.</Note>}
          <Note>{song.meta.capo > 0 ? `Chords are the shapes that you play with capo ${song.meta.capo}.` : 'Chords are as they sound. For a capo, set it in the song details first.'}</Note>
          <Button
            label="Choose another recording"
            onPress={() => {
              setOpen(false);
              onAgain();
            }}
          />
        </Sheet>
      )}
      <LeaveQuestion unsaved={!saved} message="The chords that were found will be lost. The song stays as it is." stay="Stay here" leave="Leave" />
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  pageAside: { flexDirection: 'row', gap: 16 },
  title: { color: c.text, fontSize: 21, fontWeight: '700', paddingBottom: 8 },
  controls: { gap: 10, paddingTop: 10, paddingHorizontal: 8 },
  controlsAside: { width: 330, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  round: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  play: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  now: { flex: 1, minWidth: 80, paddingLeft: 8 },
  chord: { color: c.accentText, fontSize: 24, fontWeight: '700' },
  small: { color: c.textSecondary, fontSize: 13 },
  time: { color: c.textSecondary, fontSize: 14, fontVariant: ['tabular-nums'] },
}));
