import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { ChordSheet } from '@/components/chord-sheet';
import { DisplaySheet } from '@/components/display-sheet';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import { SongView } from '@/components/song-view';
import { formatKey } from '@/music/chord';
import { createTransposer, formatTones } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import type { Chord } from '@/song/schema';
import { showSong } from '@/song/shown';
import { hasTab, shownShift, viewOf, withView, type ViewName } from '@/song/view';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';

const KEY_STEPS = [
  { label: '−1', hint: 'A whole tone lower', semitones: -2 },
  { label: '−½', hint: 'Half a tone lower', semitones: -1 },
  { label: '+½', hint: 'Half a tone higher', semitones: 1 },
  { label: '+1', hint: 'A whole tone higher', semitones: 2 },
];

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

  if (state.status !== 'ok') {
    return (
      <View style={styles.page}>
        <Stack.Screen options={{ title: '' }} />
        {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
      </View>
    );
  }

  const { song, view } = state;
  const { transpose, instrument, layers } = view;
  const { capo } = song.meta;
  const failed = (error: unknown) => setProblem(`Not saved: ${error instanceof Error ? error.message : String(error)}`);
  const changeView = (next: SongViewPrefs) => {
    setState({ ...state, view: next });
    getStorage().then(({ prefs }) => prefs.saveSongView(id, next)).then(() => setProblem(null), failed);
  };

  const shown = createTransposer(song, shownShift(capo, view));
  const heading = [shown.key && `Key ${formatKey(shown.key, naming)}`, (transpose !== 0 || !shown.key) && formatTones(transpose)].filter(Boolean).join(', ');

  /** A song with only tabs has nothing for the three views to choose from. */
  const hasLines = song.sections.some(({ blocks }) => blocks.some(({ type }) => type === 'lyric')) || !hasTab(song);
  const canPractise = showSong(song, view, naming).sections.some(({ lines }) => lines.length > 0);

  const edit = () => router.push({ pathname: '/edit/[id]', params: { id } });

  return (
    <View style={[styles.page, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen
        options={{
          title: heading,
          headerRight: () => (
            <Pressable accessibilityRole="button" style={styles.headerButton} onPress={() => setOpen({ panel: 'edit' })}>
              <Text style={styles.headerLabel}>Edit</Text>
            </Pressable>
          ),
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
            value={viewOf(layers, hasTab(song)) ?? 'custom'}
            onChange={(next) => next !== 'custom' && changeView({ ...view, layers: withView(layers, next) })}
            options={[
              { value: 'lyrics', label: 'Lyrics' },
              { value: 'chords', label: 'Chords' },
              { value: 'diagrams', label: 'Diagrams' },
            ]}
          />
        )}
        <Button small label="Display" onPress={() => setOpen({ panel: 'display' })} />
      </View>

      <ScrollView contentContainerStyle={{ paddingTop: 12, paddingBottom: 96 + bottom }} keyboardShouldPersistTaps="handled">
        <SongView
          song={song}
          view={view}
          naming={naming}
          onChord={(chord) => setOpen({ panel: 'chord', chord })}
          onStart={edit}
        />
      </ScrollView>

      {canPractise && (
        <View style={[styles.practice, { right: 16 + right, bottom: 16 + bottom }]}>
          <Button label="Practice" icon="play" kind="main" onPress={() => router.push({ pathname: '/practice/[id]', params: { id } })} />
        </View>
      )}

      {open?.panel === 'display' && <DisplaySheet view={view} tabs={hasTab(song)} onChange={changeView} onClose={() => setOpen(null)} />}
      {open?.panel === 'chord' && (
        <ChordSheet
          chord={shown.chord(open.chord)}
          naming={naming}
          instrument={instrument}
          capo={capo}
          onInstrument={(next) => changeView({ ...view, instrument: next })}
          onClose={() => setOpen(null)}
        />
      )}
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
  // Floats over the song, so it takes no height away in landscape.
  practice: { position: 'absolute' },
  headerButton: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  headerLabel: { color: c.accentText, fontSize: 16, fontWeight: '600' },
}));
