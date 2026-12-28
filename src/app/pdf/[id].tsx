import { Stack, useLocalSearchParams } from 'expo-router';

import { PdfPage } from '@/components/pdf-page';
import { SongWaiting } from '@/components/problem';
import { fileName } from '@/pdf/content';
import { partsOf } from '@/song/view';
import { useSong } from '@/storage/use-song';

export default function SongPdfScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state] = useSong(id);
  if (state.status !== 'ok') return <SongWaiting title="PDF" state={state} />;
  const { song, view } = state;
  return (
    <>
      <Stack.Screen options={{ title: `PDF of ${song.meta.title}` }} />
      <PdfPage view={view} parts={partsOf(song)} load={async () => ({ songs: [{ song, view }], book: null, name: fileName(song.meta.title, song.meta.artist) })} />
    </>
  );
}
