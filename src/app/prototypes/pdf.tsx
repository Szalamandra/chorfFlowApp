// Phase 0 prototype 2: do embedded fonts, landscape, page breaks and page numbers work on Android?
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { pageDimensions, songHtml, type PageSetup } from '@/prototypes/song-html';
import { shownShift } from '@/song/view';
import { getStorage } from '@/storage/expo-database';
import { themed } from '@/theme';

const SETUPS: PageSetup[] = [
  { size: 'A4', landscape: false },
  { size: 'A4', landscape: true },
  { size: 'Letter', landscape: false },
];

const setupName = (page: PageSetup) => `${page.size} ${page.landscape ? 'landscape' : 'portrait'}`;

async function createPdf(id: string, page: PageSetup) {
  const started = Date.now();
  const font = await Asset.fromModule(
    require('@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf'),
  ).downloadAsync();
  if (!font.localUri) throw new Error('The font file could not be read.');

  // Repeated so the song runs over several pages and page breaks fall in different places.
  const { songs, prefs } = await getStorage();
  const stored = await songs.load(id);
  if (stored.status !== 'ok') throw new Error('The song could not be read.');
  const { song } = stored;
  const transpose = shownShift(song.meta.capo, await prefs.loadSongView(id));
  const { chordNaming: naming } = await prefs.loadApp();
  const html = songHtml({
    song: { ...song, sections: Array.from({ length: 6 }, () => song.sections).flat() },
    transpose,
    naming,
    fontBase64: await new File(font.localUri).base64(),
    page,
  });
  const { uri, numberOfPages } = await Print.printToFileAsync({ html, ...pageDimensions(page) });
  return { uri, numberOfPages, milliseconds: Date.now() - started };
}

export default function PdfPrototype() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [message, setMessage] = useState('Choose a page setup.');

  const run = async (page: PageSetup) => {
    setMessage(`Creating ${setupName(page)}…`);
    try {
      const result = await createPdf(id, page);
      setMessage(`${setupName(page)}: ${result.numberOfPages} pages in ${result.milliseconds} ms\n${result.uri}`);
      await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf' });
    } catch (error) {
      setMessage(`Failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: 'PDF' }} />
      {SETUPS.map((page) => (
        <Pressable key={setupName(page)} style={styles.button} onPress={() => run(page)}>
          <Text style={styles.buttonText}>{setupName(page)}</Text>
        </Pressable>
      ))}
      <Text style={styles.message} selectable>
        {message}
      </Text>
    </ScrollView>
  );
}

const useStyles = themed((c) => ({
  screen: { padding: 16, gap: 12 },
  button: { minHeight: 52, borderRadius: 12, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: c.text, fontSize: 16, fontWeight: '600' },
  message: { color: c.textSecondary, fontSize: 14 },
}));
