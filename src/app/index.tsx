// Phase 1 only: a page for trying the song model in the browser preview. The library replaces it in Phase 2.
import { Link, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { SongLine } from '@/components/song-line';
import { formatChord, formatKey, type ChordNaming } from '@/music/chord';
import { cursorAfterEdit, editLineText } from '@/music/edit-line';
import { createTransposer, formatTones } from '@/music/transpose';
import { loadShownSong } from '@/prototypes/shown-song';
import { lyricsSample } from '@/song/samples';
import type { LyricLine, SongDoc } from '@/song/schema';
import { getStorage } from '@/storage/expo-database';

const SIZES = [16, 20, 26, 34, 44];
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function TestPage() {
  const [song, setSong] = useState<SongDoc | null>(null);
  const [transpose, setTranspose] = useState(0);
  const [fontSize, setFontSize] = useState(20);
  const [naming, setNaming] = useState<ChordNaming>('english');
  const [lineId, setLineId] = useState<string | null>(null);
  const [status, setStatus] = useState('Opening the database…');
  const selectionEnd = useRef<number | null>(null);

  useEffect(() => {
    loadShownSong()
      .then((loaded) => {
        setNaming(loaded.naming);
        setTranspose(loaded.transpose);
        setFontSize(loaded.fontSize);
        setSong(loaded.song);
        setStatus('Loaded from the database');
      })
      .catch((error: unknown) => setStatus(`Problem: ${message(error)}`));
  }, []);

  const store = (work: (storage: Awaited<ReturnType<typeof getStorage>>) => Promise<unknown>) => {
    getStorage()
      .then(work)
      .then((revision) => setStatus(typeof revision === 'number' ? `Song saved, revision ${revision}` : 'Setting saved'))
      .catch((error: unknown) => setStatus(`Not saved: ${message(error)}`));
  };
  const changeView = (next: { transpose: number; fontSize: number }) => {
    setTranspose(next.transpose);
    setFontSize(next.fontSize);
    store(({ prefs }) => prefs.saveSongView(lyricsSample.id, next));
  };
  const moveKey = (semitones: number) => {
    const next = transpose + semitones;
    if (Math.abs(next) <= 11) changeView({ transpose: next, fontSize });
  };
  const changeNaming = (next: ChordNaming) => {
    setNaming(next);
    store(({ prefs }) => prefs.saveApp({ chordNaming: next }));
  };
  const changeSong = (next: SongDoc) => {
    setSong(next);
    store(({ songs }) => songs.save(next));
  };

  if (!song) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: 'ChordFlow test page' }} />
        <Text style={styles.note}>{status}</Text>
      </View>
    );
  }

  const shown = createTransposer(song, transpose);
  const lines = song.sections.flatMap((s) => s.blocks).filter((b): b is LyricLine => b.type === 'lyric');
  const line = lines.find((l) => l.id === lineId);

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
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'ChordFlow test page' }} />
      <View style={styles.row}>
        <Choice label="−1" hint="A whole tone lower" onPress={() => moveKey(-2)} />
        <Choice label="−½" hint="Half a tone lower" onPress={() => moveKey(-1)} />
        <Text style={styles.value}>{formatTones(transpose)}</Text>
        <Choice label="+½" hint="Half a tone higher" onPress={() => moveKey(1)} />
        <Choice label="+1" hint="A whole tone higher" onPress={() => moveKey(2)} />
      </View>
      <View style={styles.row}>
        <Choice label="English" on={naming === 'english'} onPress={() => changeNaming('english')} />
        <Choice label="Magyar" on={naming === 'hungarian'} onPress={() => changeNaming('hungarian')} />
      </View>
      <View style={styles.row}>
        {SIZES.map((size) => (
          <Choice key={size} label={String(size)} on={size === fontSize} onPress={() => changeView({ transpose, fontSize: size })} />
        ))}
      </View>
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
      <Text style={styles.note}>{status}</Text>

      <ScrollView contentContainerStyle={styles.song}>
        <Text style={styles.title}>{song.meta.title}</Text>
        {shown.key && <Text style={styles.note}>Key: {formatKey(shown.key, naming)}</Text>}
        {song.sections.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={styles.label}>{section.label}</Text>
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
        <Text style={styles.note}>Tap a line to edit its words.</Text>
        <View style={styles.row}>
          <Choice label="Restore the sample song" onPress={() => changeSong(lyricsSample)} />
        </View>
        <Text style={styles.note}>
          <Link href="/prototypes/pdf" style={styles.link}>PDF view of this song</Link>
          {'      '}
          <Link href="/prototypes/grid" style={styles.link}>Touch grid test</Link>
        </Text>
      </ScrollView>
    </View>
  );
}

function Choice({ label, hint, on = false, onPress }: { label: string; hint?: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} onPress={onPress} style={[styles.button, on && styles.buttonOn]}>
      <Text style={[styles.buttonText, on && styles.buttonTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  value: { color: '#F3EEE3', fontSize: 16, minWidth: 96, textAlign: 'center' },
  button: { minWidth: 48, minHeight: 48, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#24221F' },
  buttonOn: { backgroundColor: '#7FB5AC' },
  buttonText: { color: '#F3EEE3', fontSize: 16 },
  buttonTextOn: { color: '#141311', fontWeight: '700' },
  input: { color: '#F3EEE3', fontSize: 18, minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: '#7FB5AC', paddingHorizontal: 12 },
  note: { color: '#B8B0A1', fontSize: 14 },
  link: { color: '#7FB5AC', textDecorationLine: 'underline' },
  song: { paddingVertical: 8, paddingBottom: 48, gap: 16 },
  title: { color: '#F3EEE3', fontSize: 24, fontWeight: '700' },
  section: { gap: 8 },
  label: { color: '#B8B0A1', fontSize: 13, fontWeight: '700' },
  selected: { backgroundColor: '#24221F', borderRadius: 8 },
});
