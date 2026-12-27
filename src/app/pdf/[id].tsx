import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Note } from '@/components/note';
import { PdfPage } from '@/components/pdf-page';
import { fileName } from '@/pdf/content';
import { hasTab } from '@/song/view';
import { useSong } from '@/storage/use-song';

export default function SongPdfScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state] = useSong(id);
  if (state.status !== 'ok') {
    return (
      <View style={{ padding: 16 }}>
        <Stack.Screen options={{ title: 'PDF' }} />
        {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
      </View>
    );
  }
  const { song, view } = state;
  return (
    <>
      <Stack.Screen options={{ title: `PDF of ${song.meta.title}` }} />
      <PdfPage view={view} tabs={hasTab(song)} load={async () => ({ songs: [{ song, view }], book: null, name: fileName(song.meta.title, song.meta.artist) })} />
    </>
  );
}
