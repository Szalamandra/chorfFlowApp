// Browser preview of prototype 2. It shows the print layout only: the real PDF is made on Android.
import { Stack, useLocalSearchParams } from 'expo-router';
import { createElement, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatKey } from '@/music/chord';
import { transposeKey } from '@/music/transpose';
import { pageDimensions, songHtml, type PageSetup } from '@/prototypes/song-html';
import { useSettings } from '@/settings/settings-context';
import { shownShift } from '@/song/view';
import { useSong } from '@/storage/use-song';
import { themed } from '@/theme';

const SETUPS: PageSetup[] = [
  { size: 'A4', landscape: false },
  { size: 'A4', landscape: true },
  { size: 'Letter', landscape: false },
];

const setupName = (page: PageSetup) => `${page.size} ${page.landscape ? 'landscape' : 'portrait'}`;

export default function PdfPreview() {
  const [page, setPage] = useState<PageSetup>({ size: 'A4', landscape: false });
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state] = useSong(id);
  const { chordNaming: naming } = useSettings().settings;

  const shown = state.status === 'ok' ? { song: state.song, transpose: shownShift(state.song.meta.capo, state.view), naming } : null;
  const problem = state.status === 'problem' ? state.problem : null;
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
          {[setupName(page), key && `key ${formatKey(transposeKey(key, shown.transpose), shown.naming)}`].filter(Boolean).join(', ')}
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

const useStyles = themed((c) => ({
  screen: { flex: 1, padding: 16, gap: 12 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, backgroundColor: c.surfaceRaised, justifyContent: 'center' },
  buttonText: { color: c.text },
  note: { color: c.textSecondary, fontSize: 13 },
}));
