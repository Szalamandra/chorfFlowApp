import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { PdfPage, type PdfSource } from '@/components/pdf-page';
import { Problem } from '@/components/problem';
import { fileName, orderSongs } from '@/pdf/content';
import type { PrintedSong } from '@/pdf/template';
import { notSaved } from '@/problem';
import type { SongbookPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { getStorage } from '@/storage/expo-database';
import type { SongSummary } from '@/storage/song-repository';
import { useLoaded } from '@/storage/use-loaded';
import { themed } from '@/theme';

const NO_TITLE = 'Songbook';

async function loadSongs(chosen: readonly SongSummary[], title: string): Promise<PdfSource> {
  const { songs, prefs } = await getStorage();
  const printed: PrintedSong[] = [];
  const unreadable: string[] = [];
  for (const { id, title: name } of chosen) {
    const stored = await songs.load(id);
    if (stored.status === 'ok') printed.push({ song: stored.song, view: await prefs.loadSongView(id) });
    else unreadable.push(`“${name}”`);
  }
  if (printed.length === 0) throw new Error('None of the songs can be read.');
  const warning = unreadable.length > 0 ? `Left out, because they can't be read: ${unreadable.join(', ')}.` : undefined;
  return { songs: printed, book: title, name: fileName(title), warning };
}

const listSongs = () => getStorage().then(({ songs }) => songs.list());

export default function SongbookScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { settings, update } = useSettings();
  const { songbook } = settings;
  const { data: library, problem: unread, reload } = useLoaded(listSongs);
  const [title, setTitle] = useState(songbook.title);
  const [problem, setProblem] = useState<string | null>(null);

  const change = (changes: Partial<SongbookPrefs>) => {
    update({ songbook: { ...songbook, title, ...changes } }).then(() => setProblem(null), (error: unknown) => setProblem(notSaved(error)));
  };

  const byId = new Map(library?.map((song) => [song.id, song]));
  const chosen = orderSongs(songbook.songs.flatMap((id) => byId.get(id) ?? []), songbook.order);
  const count = `${chosen.length} ${chosen.length === 1 ? 'song' : 'songs'}`;

  return (
    <>
      <Stack.Screen options={{ title: 'Songbook' }} />
      <PdfPage
        view={null}
        parts={{ tabs: true, piano: true }}
        load={() => loadSongs(chosen, title.trim() || NO_TITLE)}
        missing={library && chosen.length === 0 ? 'Choose the songs first.' : undefined}>
        {problem && <Note kind="danger">{problem}</Note>}
        {unread && <Problem text={`Your songs could not be loaded. Details: ${unread}`} retry={reload} />}
        <Field
          label="Title"
          placeholder={NO_TITLE}
          value={title}
          maxLength={200}
          onChangeText={(next) => {
            setTitle(next);
            change({ title: next });
          }}
        />
        <View style={styles.songs}>
          <Text style={styles.count}>{library ? count : ''}</Text>
          <Button label="Choose songs" onPress={() => router.push('/songbook/songs')} />
        </View>
        <ChoiceRow
          label="Order"
          value={songbook.order}
          onChange={(order) => change({ order })}
          options={[
            { value: 'az', label: 'A to Z' },
            { value: 'chosen', label: 'As I chose them' },
          ]}
        />
      </PdfPage>
    </>
  );
}

const useStyles = themed((c) => ({
  songs: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  count: { flex: 1, color: c.text, fontSize: 17 },
}));
