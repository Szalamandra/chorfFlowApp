// Browser preview of prototype 2. It shows the print layout only: the real PDF is made on Android.
import { Stack } from 'expo-router';
import { createElement, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatKey } from '@/music/chord';
import { formatTones, transposeKey } from '@/music/transpose';
import { loadShownSong, type ShownSong } from '@/prototypes/shown-song';
import { pageDimensions, songHtml, type PageSetup } from '@/prototypes/song-html';

const SETUPS: PageSetup[] = [
  { size: 'A4', landscape: false },
  { size: 'A4', landscape: true },
  { size: 'Letter', landscape: false },
];

const setupName = (page: PageSetup) => `${page.size} ${page.landscape ? 'landscape' : 'portrait'}`;

export default function PdfPreview() {
  const [page, setPage] = useState<PageSetup>({ size: 'A4', landscape: false });
  const [shown, setShown] = useState<ShownSong | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    loadShownSong()
      .then(setShown)
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)));
  }, []);

  const key = shown?.song.meta.key;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'PDF layout preview' }} />
      <View style={styles.toolbar}>
        {SETUPS.map((setup) => (
          <Pressable key={setupName(setup)} style={styles.button} onPress={() => setPage(setup)}>
            <Text style={styles.buttonText}>{setupName(setup)}</Text>
          </Pressable>
        ))}
      </View>
      {shown && (
        <Text style={styles.note}>
          {setupName(page)}, {key ? `key ${formatKey(transposeKey(key, shown.transpose), shown.naming)} ` : ''}({formatTones(shown.transpose)})
        </Text>
      )}
      <Text style={styles.note}>{problem ?? 'Layout only, without the embedded font, page breaks or page numbers.'}</Text>
      {shown &&
        createElement('iframe', {
          title: 'PDF layout',
          srcDoc: songHtml({ song: shown.song, transpose: shown.transpose, naming: shown.naming, fontBase64: '', page }),
          style: {
            width: pageDimensions(page).width,
            maxWidth: '100%',
            flex: 1,
            alignSelf: 'center',
            background: '#fff',
            border: 0,
            padding: 24,
            boxSizing: 'border-box',
          },
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#24221F', justifyContent: 'center' },
  buttonText: { color: '#F3EEE3' },
  note: { color: '#B8B0A1', fontSize: 13 },
});
