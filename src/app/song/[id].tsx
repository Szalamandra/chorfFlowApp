import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { ChordSheet } from '@/components/chord-sheet';
import { DisplaySheet } from '@/components/display-sheet';
import { HeaderButton } from '@/components/header-button';
import { Note } from '@/components/note';
import { SongWaiting } from '@/components/problem';
import { Sheet } from '@/components/sheet';
import { SongView } from '@/components/song-view';
import { useGrowing } from '@/components/use-growing';
import { formatChord, formatKey } from '@/music/chord';
import { createTransposer, formatTones } from '@/music/transpose';
import { notSaved } from '@/problem';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { chordsOf } from '@/song/chords-of';
import { countLines } from '@/song/first-lines';
import type { Chord } from '@/song/schema';
import { showSong } from '@/song/shown';
import { partsOf, shownShift, viewOf, viewsFor, withView, type ViewName } from '@/song/view';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';

const KEY_STEPS = [
  { label: '−1', hint: 'A whole tone lower', semitones: -2 },
  { label: '−½', hint: 'Half a tone lower', semitones: -1 },
  { label: '+½', hint: 'Half a tone higher', semitones: 1 },
  { label: '+1', hint: 'A whole tone higher', semitones: 2 },
];

const VIEW_NAMES: Record<ViewName, string> = { lyrics: 'Lyrics', chords: 'Chords', diagrams: 'Diagrams', notes: 'Notes' };

type Open = { panel: 'display' } | { panel: 'edit' } | { panel: 'chord'; chord: Chord } | null;

export default function SongScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { bottom, left, right } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { chordNaming: naming } = useSettings().settings;
  const [state, setState] = useSong(id);
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const { count, ...growing } = useGrowing(state.status === 'ok' ? countLines(state.song) : 0);

  if (state.status !== 'ok') return <SongWaiting title="" state={state} />;

  const { song, view } = state;
  const { transpose, instrument, layers } = view;
  const { capo } = song.meta;
  const failed = (error: unknown) => setProblem(notSaved(error));
  const changeView = (next: SongViewPrefs) => {
    setState({ ...state, view: next });
    getStorage().then(({ prefs }) => prefs.saveSongView(id, next)).then(() => setProblem(null), failed);
  };

  const shown = createTransposer(song, shownShift(capo, view));
  const heading = [shown.key && `Key ${formatKey(shown.key, naming)}`, (transpose !== 0 || !shown.key) && formatTones(transpose)].filter(Boolean).join(', ');

  const parts = partsOf(song);
  /** A song with only tabs or piano notes has nothing for the views to choose from. */
  const hasLines = song.sections.some(({ blocks }) => blocks.some(({ type }) => type === 'lyric' || type === 'chart')) || !(parts.tabs || parts.piano);
  const { sections, chords, pianoRange } = showSong(song, view, naming);
  const canPractise = sections.some(({ lines }) => lines.length > 0);

  const openChord = open?.panel === 'chord' ? chords.get(formatChord(shown.chord(open.chord), naming)) : undefined;

  const edit = () => router.push({ pathname: '/edit/[id]', params: { id } });
  const listen = () => router.push({ pathname: '/listen/[id]', params: { id } });
  const hasWords = song.sections.some(({ blocks }) => blocks.some((block) => block.type === 'lyric' && block.text.trim() !== ''));

  return (
    <View style={[styles.page, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen
        options={{
          title: heading,
          headerRight: () => <HeaderButton label="Edit" onPress={() => setOpen({ panel: 'edit' })} />,
        }}
      />
      {problem && <Note kind="danger">{problem}</Note>}
      <View style={styles.tools}>
        <ChoiceRow
          label="Instrument"
          hideLabel
          value={instrument}
          onChange={(next) => changeView({ ...view, instrument: next })}
          options={[
            { value: 'guitar', label: 'Guitar' },
            { value: 'piano', label: 'Piano' },
          ]}
        />
        <View style={styles.keys}>
          {KEY_STEPS.map(({ label, hint, semitones }) => (
            <Button
              key={label}
              small
              label={label}
              hint={hint}
              disabled={Math.abs(transpose + semitones) > 11}
              onPress={() => changeView({ ...view, transpose: transpose + semitones })}
            />
          ))}
        </View>
        {hasLines && (
          <ChoiceRow<ViewName | 'custom'>
            label="View"
            hideLabel
            tight
            value={viewOf(layers, parts) ?? 'custom'}
            onChange={(next) => next !== 'custom' && changeView({ ...view, layers: withView(layers, next) })}
            options={viewsFor(parts).map((value) => ({ value, label: VIEW_NAMES[value] }))}
          />
        )}
        <Button small label="Display" onPress={() => setOpen({ panel: 'display' })} />
      </View>

      <ScrollView {...growing} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: 12, paddingBottom: 96 + bottom }} keyboardShouldPersistTaps="handled">
        {hasWords && chordsOf(song).length === 0 && (
          <View style={styles.listen}>
            <Button label="Chords from a recording" onPress={listen} />
          </View>
        )}
        <SongView
          song={song}
          view={view}
          naming={naming}
          first={count}
          onChord={(chord) => setOpen({ panel: 'chord', chord })}
          onStart={edit}
        />
      </ScrollView>

      {canPractise && (
        <View style={[styles.practice, { right: 16 + right, bottom: 16 + bottom }]}>
          <Button label="Practice" icon="play" kind="main" onPress={() => router.push({ pathname: '/practice/[id]', params: { id } })} />
        </View>
      )}

      {open?.panel === 'display' && <DisplaySheet view={view} parts={parts} onChange={changeView} onClose={() => setOpen(null)} />}
      {openChord && <ChordSheet chord={openChord} range={pianoRange} view={view} naming={naming} capo={capo} onChange={changeView} onClose={() => setOpen(null)} />}
      {open?.panel === 'edit' && (
        <Sheet title="Edit" onClose={() => setOpen(null)}>
          <Button
            label="Edit song"
            onPress={() => {
              setOpen(null);
              edit();
            }}
          />
          <Button
            label="Edit details"
            onPress={() => {
              setOpen(null);
              router.push({ pathname: '/details/[id]', params: { id } });
            }}
          />
          {hasWords && (
            <Button
              label="Chords from a recording"
              onPress={() => {
                setOpen(null);
                listen();
              }}
            />
          )}
          <Button
            label="PDF"
            onPress={() => {
              setOpen(null);
              router.push({ pathname: '/pdf/[id]', params: { id } });
            }}
          />
        </Sheet>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, padding: 16, paddingTop: 8, paddingBottom: 0, gap: 8, width: '100%', maxWidth: 960, alignSelf: 'center' },
  // Two rows on a phone held upright, one row in landscape.
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  keys: { flexDirection: 'row', gap: 4 },
  listen: { alignItems: 'flex-start', paddingBottom: 16 },
  // Floats over the song, so it takes no height away in landscape.
  practice: { position: 'absolute' },
}));
