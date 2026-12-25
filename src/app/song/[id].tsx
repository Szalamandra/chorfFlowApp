// The song page until Phase 3 brings the real viewer: key, text size, and editing the words of a line.
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Note } from '@/components/note';
import { SongLine } from '@/components/song-line';
import { formatChord, formatKey } from '@/music/chord';
import { cursorAfterEdit, editLineText } from '@/music/edit-line';
import { createTransposer, formatTones } from '@/music/transpose';
import type { SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import type { LyricLine, SongDoc } from '@/song/schema';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';
import { themed, TITLE_FONT } from '@/theme';

const SIZES = [14, 16, 18, 20, 23, 26, 30, 34, 39, 44];
const isWebLink = (link: string) => /^https?:\/\//i.test(link);

export default function SongScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { chordNaming: naming } = useSettings().settings;
  const [state, setState] = useSong(id);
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
  const { transpose, fontSize } = view;
  const failed = (error: unknown) => setProblem(`Not saved: ${error instanceof Error ? error.message : String(error)}`);
  const changeSong = (next: SongDoc) => {
    setState({ ...state, song: next });
    getStorage().then(({ songs }) => songs.save(next)).then(() => setProblem(null), failed);
  };
  const changeView = (next: SongViewPrefs) => {
    setState({ ...state, view: next });
    getStorage().then(({ prefs }) => prefs.saveSongView(id, next)).then(() => setProblem(null), failed);
  };
  const moveKey = (semitones: number) => {
    if (Math.abs(transpose + semitones) <= 11) changeView({ ...view, transpose: transpose + semitones });
  };
  const larger = SIZES.find((size) => size > fontSize);
  const smaller = SIZES.findLast((size) => size < fontSize);

  const shown = createTransposer(song, transpose);
  const { artist, bpm, timeSignature, capo, links, notes } = song.meta;
  const line = song.sections.flatMap((s) => s.blocks).find((b): b is LyricLine => b.type === 'lyric' && b.id === lineId);
  const facts = [
    shown.key && `Key ${formatKey(shown.key, naming)}`,
    bpm && `${bpm} BPM`,
    `${timeSignature.beats}/${timeSignature.unit}`,
    capo > 0 && `capo ${capo}`,
  ].filter(Boolean);

  const changeLine = (text: string) => {
    if (!line) return;
    const cursor = selectionEnd.current === null ? undefined : cursorAfterEdit(line.text, text, selectionEnd.current);
    const edited = editLineText(line, text, cursor);
    changeSong({
      ...song,
      sections: song.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.id === edited.id ? edited : b)) })),
    });
  };

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title: '' }} />
      <View style={styles.tools}>
        <Button label="−1" hint="A whole tone lower" onPress={() => moveKey(-2)} />
        <Button label="−½" hint="Half a tone lower" onPress={() => moveKey(-1)} />
        <Text style={styles.value}>{formatTones(transpose)}</Text>
        <Button label="+½" hint="Half a tone higher" onPress={() => moveKey(1)} />
        <Button label="+1" hint="A whole tone higher" onPress={() => moveKey(2)} />
      </View>
      {problem && <Note kind="danger">{problem}</Note>}
      {line && (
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
      )}

      <ScrollView contentContainerStyle={styles.song} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <Text style={styles.title}>{song.meta.title}</Text>
          {artist && <Text style={styles.artist}>{artist}</Text>}
          <Note>{facts.join(', ')}</Note>
        </View>
        {song.sections.map((section) => (
          <View key={section.id} style={styles.section}>
            {section.label !== '' && <Text style={styles.label}>{section.label}</Text>}
            {section.blocks.map(
              (block) =>
                block.type === 'lyric' && (
                  <Pressable
                    key={block.id}
                    onPress={() => {
                      selectionEnd.current = null;
                      setLineId(block.id === lineId ? null : block.id);
                    }}
                    style={block.id === lineId && styles.selected}>
                    <SongLine
                      text={block.text}
                      chords={block.chords.map((c) => ({ at: c.at, name: formatChord(shown.chord(c.chord), naming) }))}
                      fontSize={fontSize}
                    />
                  </Pressable>
                ),
            )}
          </View>
        ))}
        <Note>{song.sections.length > 0 ? 'Tap a line to edit its words.' : 'This song has no words yet.'}</Note>
        {(notes !== '' || links.length > 0) && (
          <View style={styles.section}>
            <Text style={styles.label}>Notes and links</Text>
            {notes !== '' && <Text style={styles.notes}>{notes}</Text>}
            {links.map((link, i) =>
              isWebLink(link) ? (
                <Text key={i} accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(link).catch(() => setProblem(`This link could not be opened: ${link}`))}>
                  {link}
                </Text>
              ) : (
                <Text key={i} style={styles.notes} selectable>{link}</Text>
              ),
            )}
          </View>
        )}
        <View style={styles.tools}>
          <Button label="A−" hint="Smaller text" disabled={!smaller} onPress={() => smaller && changeView({ ...view, fontSize: smaller })} />
          <Button label="A+" hint="Larger text" disabled={!larger} onPress={() => larger && changeView({ ...view, fontSize: larger })} />
          <Link href={{ pathname: '/details/[id]', params: { id } }} style={styles.link}>Edit details</Link>
          <Link href={{ pathname: '/prototypes/pdf', params: { id } }} style={styles.link}>PDF view</Link>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, padding: 16, paddingBottom: 0, gap: 8, width: '100%', maxWidth: 960, alignSelf: 'center' },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  value: { color: c.text, fontSize: 16, minWidth: 88, flexShrink: 1, textAlign: 'center' },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.accent, color: c.text, fontSize: 18 },
  song: { paddingTop: 12, paddingBottom: 64, gap: 24 },
  head: { gap: 4 },
  title: { color: c.text, fontSize: 28, lineHeight: 36, fontFamily: TITLE_FONT },
  artist: { color: c.text, fontSize: 17 },
  section: { gap: 8 },
  label: { color: c.muted, fontSize: 15, fontWeight: '700' },
  selected: { backgroundColor: c.surface, borderRadius: 8 },
  notes: { color: c.text, fontSize: 16, lineHeight: 24 },
  link: { color: c.accent, fontSize: 16, paddingVertical: 14, paddingHorizontal: 4, textDecorationLine: 'underline' },
}));
