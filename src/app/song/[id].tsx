// The viewer. Editing the words of a line stays here until Phase 4 brings the real editor.
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { ChordSheet } from '@/components/chord-sheet';
import { DisplaySheet } from '@/components/display-sheet';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import { SongView } from '@/components/song-view';
import { formatKey } from '@/music/chord';
import { cursorAfterEdit, editLineText } from '@/music/edit-line';
import { createTransposer, formatTones } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import type { Chord, LyricLine, SongDoc } from '@/song/schema';
import { shownShift, viewOf, withView, type ViewName } from '@/song/view';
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
  const [editing, setEditing] = useState(false);
  const [lineId, setLineId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const selectionEnd = useRef<number | null>(null);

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
  const changeSong = (next: SongDoc) => {
    setState({ ...state, song: next });
    getStorage().then(({ songs }) => songs.save(next)).then(() => setProblem(null), failed);
  };
  const changeView = (next: SongViewPrefs) => {
    setState({ ...state, view: next });
    getStorage().then(({ prefs }) => prefs.saveSongView(id, next)).then(() => setProblem(null), failed);
  };

  const shown = createTransposer(song, shownShift(capo, view));
  const heading = [shown.key && `Key ${formatKey(shown.key, naming)}`, (transpose !== 0 || !shown.key) && formatTones(transpose)].filter(Boolean).join(', ');

  const line = song.sections.flatMap((s) => s.blocks).find((b): b is LyricLine => b.type === 'lyric' && b.id === lineId);
  const changeLine = (text: string) => {
    if (!line) return;
    const cursor = selectionEnd.current === null ? undefined : cursorAfterEdit(line.text, text, selectionEnd.current);
    const edited = editLineText(line, text, cursor);
    changeSong({
      ...song,
      sections: song.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.id === edited.id ? edited : b)) })),
    });
  };
  const stopEditing = () => {
    setEditing(false);
    setLineId(null);
  };

  return (
    <View style={[styles.page, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen
        options={{
          title: editing ? 'Edit words' : heading,
          headerRight: () => (
            <Pressable accessibilityRole="button" style={styles.headerButton} onPress={() => (editing ? stopEditing() : setOpen({ panel: 'edit' }))}>
              <Text style={styles.headerLabel}>{editing ? 'Done' : 'Edit'}</Text>
            </Pressable>
          ),
        }}
      />
      {problem && <Note kind="danger">{problem}</Note>}
      {editing ? (
        line ? (
          <TextInput
            key={line.id}
            accessibilityLabel="Lyrics"
            style={styles.input}
            value={line.text}
            onChangeText={changeLine}
            onSelectionChange={(event) => {
              selectionEnd.current = event.nativeEvent.selection.end;
            }}
          />
        ) : (
          <Note>Tap a line to edit its words. Changes are saved as you type.</Note>
        )
      ) : (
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
          <ChoiceRow<ViewName | 'custom'>
            label="View"
            hideLabel
            value={viewOf(layers) ?? 'custom'}
            onChange={(next) => next !== 'custom' && changeView({ ...view, layers: withView(layers, next) })}
            options={[
              { value: 'lyrics', label: 'Lyrics' },
              { value: 'chords', label: 'Chords' },
              { value: 'diagrams', label: 'Diagrams' },
            ]}
          />
          <Button small label="Display" onPress={() => setOpen({ panel: 'display' })} />
        </View>
      )}

      <ScrollView contentContainerStyle={{ paddingTop: 12, paddingBottom: 48 + bottom }} keyboardShouldPersistTaps="handled">
        <SongView
          song={song}
          // The words can only be edited where they are visible.
          view={editing ? { ...view, layers: withView(layers, 'chords') } : view}
          naming={naming}
          onChord={(chord) => setOpen({ panel: 'chord', chord })}
          onLine={
            editing
              ? (tapped) => {
                  selectionEnd.current = null;
                  setLineId(tapped.id === lineId ? null : tapped.id);
                }
              : undefined
          }
          chosenLine={lineId}
        />
      </ScrollView>

      {open?.panel === 'display' && <DisplaySheet view={view} onChange={changeView} onClose={() => setOpen(null)} />}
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
            label="Edit words"
            onPress={() => {
              setOpen(null);
              setEditing(true);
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
            label="PDF view"
            onPress={() => {
              setOpen(null);
              router.push({ pathname: '/prototypes/pdf', params: { id } });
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
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.accentText, backgroundColor: c.surface, color: c.text, fontSize: 18 },
  headerButton: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  headerLabel: { color: c.accentText, fontSize: 16, fontWeight: '600' },
}));
