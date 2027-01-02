import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Backup } from '@/backup/format';
import { loadOwnSongs } from '@/backup/library-songs';
import { backupReminder } from '@/backup/reminder';
import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { FixedText } from '@/components/fixed-text';
import { HeaderButton, HeaderIcon } from '@/components/header-button';
import { Loading } from '@/components/loading';
import { Note } from '@/components/note';
import { Problem } from '@/components/problem';
import { SearchField } from '@/components/search-field';
import { Sheet } from '@/components/sheet';
import { formatKey } from '@/music/chord';
import { messageOf } from '@/problem';
import { deleteRecording } from '@/listen/files';
import { useSettings } from '@/settings/settings-context';
import { duplicateSong } from '@/song/details';
import { searchSongs } from '@/song/search';
import { getStorage } from '@/storage/expo-database';
import type { SongSummary } from '@/storage/song-repository';
import { useLoaded } from '@/storage/use-loaded';
import { themed } from '@/theme';

/** `own` holds the songs that come with the app. An empty library offers them. */
type Library = { songs: SongSummary[]; reminder: string | null; own: Backup | null };
type Filter = 'all' | SongSummary['kind'];
type Open = { song: SongSummary; step: 'menu' | 'delete' } | null;

async function loadLibrary(): Promise<Library> {
  const { songs, backups } = await getStorage();
  const list = await songs.list();
  return { songs: list, reminder: backupReminder(await backups.exportState(), new Date()), own: list.length === 0 ? loadOwnSongs() : null };
}

async function addOwnSongs(own: Backup): Promise<void> {
  await (await getStorage()).backups.restore(own, 'merge');
}

async function remove(id: string): Promise<void> {
  await (await getStorage()).songs.remove(id);
  await deleteRecording(id);
}

async function duplicate(id: string): Promise<void> {
  const { songs, prefs } = await getStorage();
  const stored = await songs.load(id);
  if (stored.status !== 'ok') throw new Error("This song can't be read, so it can't be duplicated.");
  await songs.add(duplicateSong(stored.song, randomUUID()), await prefs.loadSongView(id));
}

const day = (date: string) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function LibraryScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { bottom, left, right } = useSafeAreaInsets();
  const { chordNaming } = useSettings().settings;
  const { data: library, problem: unread, reload } = useLoaded(loadLibrary);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const run = (work: Promise<void>) => {
    setOpen(null);
    setProblem(null);
    work.catch((error: unknown) => setProblem(messageOf(error))).finally(reload);
  };

  const songs = library?.songs ?? [];
  // The filter only shows while there is something to choose from.
  const mixed = new Set(songs.map(({ kind }) => kind)).size > 1;
  const found = searchSongs(songs, query).filter((song) => !mixed || filter === 'all' || song.kind === filter);
  const empty = library !== null && library.songs.length === 0;

  return (
    <View style={[styles.page, { paddingLeft: left, paddingRight: right }]}>
      <Stack.Screen
        options={{
          title: 'ChordFlow',
          headerTitle: () => (
            <View style={styles.brand}>
              <Image source={require('@/assets/logo.png')} accessible={false} style={{ width: 32, height: 32 }} />
              <FixedText style={styles.brandName}>ChordFlow</FixedText>
            </View>
          ),
          headerRight: () => (
            <View style={styles.header}>
              <HeaderIcon icon="metronome" label="Metronome" onPress={() => router.push('/metronome')} />
              <HeaderButton plain label="Settings" onPress={() => router.push('/settings')} />
            </View>
          ),
        }}
      />
      {!empty && <SearchField value={query} onChange={setQuery} />}
      {mixed && (
        <View style={styles.filter}>
          <ChoiceRow
            label="Type of song"
            hideLabel
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'lyrics', label: 'With lyrics' },
              { value: 'instrumental', label: 'Instrumental' },
            ]}
          />
        </View>
      )}
      {problem && <View style={styles.notice}><Note kind="danger">{problem}</Note></View>}
      {unread && <View style={styles.notice}><Problem text={`Your songs could not be loaded. Details: ${unread}`} retry={reload} /></View>}

      <FlatList
        data={found}
        keyExtractor={(song) => song.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          library?.reminder && !query.trim() ? (
            <Pressable accessibilityRole="button" style={styles.reminder} onPress={() => router.push('/backup')}>
              <Note kind="warning">{library.reminder}</Note>
              <Text style={styles.reminderAction}>Back up now</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          empty ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Your songbook is empty</Text>
              <Note>Add your first song, or bring your songs back from a backup file.</Note>
              {library.own && <Button label={`Add my ${library.own.songs.length === 1 ? 'song' : `${library.own.songs.length} songs`}`} onPress={() => library.own && run(addOwnSongs(library.own))} />}
              <Button label="Restore a backup" onPress={() => router.push('/backup')} />
            </View>
          ) : library ? (
            <View style={styles.empty}><Note>No song matches “{query.trim()}”.</Note></View>
          ) : unread ? undefined : (
            <Loading />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={styles.song} onPress={() => router.push({ pathname: '/song/[id]', params: { id: item.id } })}>
              <View style={styles.keyTile}>
                <FixedText style={styles.key} numberOfLines={1}>{item.key ? formatKey(item.key, chordNaming) : '–'}</FixedText>
              </View>
              <View style={styles.words}>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                {item.artist && <Text style={styles.detail} numberOfLines={1}>{item.artist}</Text>}
                <Text style={styles.detail}>{`${item.bpm ? `${item.bpm} BPM, changed` : 'Changed'} ${day(item.updatedAt)}`}</Text>
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`More for ${item.title}`} style={styles.more} onPress={() => setOpen({ song: item, step: 'menu' })}>
              <Text style={styles.moreLabel}>⋮</Text>
            </Pressable>
          </View>
        )}
      />

      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        <View style={styles.main}>
          <Button label="New song" kind="main" onPress={() => router.push('/new')} />
        </View>
        {library !== null && !empty && <Button label="Songbook" onPress={() => router.push('/songbook')} />}
      </View>

      {open?.step === 'menu' && (
        <Sheet title={open.song.title} onClose={() => setOpen(null)}>
          <Button
            label="Edit details"
            onPress={() => {
              setOpen(null);
              router.push({ pathname: '/details/[id]', params: { id: open.song.id } });
            }}
          />
          <Button label="Duplicate" onPress={() => run(duplicate(open.song.id))} />
          <Button label="Delete" kind="danger" onPress={() => setOpen({ ...open, step: 'delete' })} />
        </Sheet>
      )}
      {open?.step === 'delete' && (
        <Sheet
          title={`Delete “${open.song.title}”?`}
          message="It disappears from the library, and so does its recording. Only a backup file can bring the song back. The recording isn’t in the backup."
          onClose={() => setOpen(null)}>
          <Button label="Delete song" kind="danger" onPress={() => run(remove(open.song.id))} />
          <Button label="Keep song" onPress={() => setOpen(null)} />
        </Sheet>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center' },
  brandName: { color: c.text, fontSize: 21, fontWeight: '700' },
  filter: { paddingHorizontal: 16, paddingVertical: 4 },
  notice: { paddingHorizontal: 20, paddingVertical: 8 },
  list: { padding: 16, paddingTop: 8, gap: 10, flexGrow: 1 },
  reminder: { padding: 16, gap: 4, borderRadius: 16, borderWidth: 1, borderColor: c.accentText },
  reminderAction: { color: c.text, fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  song: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  // The key takes the place of a cover picture, in the colour of the chords.
  keyTile: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  key: { color: c.accentText, fontSize: 20, fontWeight: '700' },
  words: { flex: 1, gap: 2 },
  title: { color: c.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  detail: { color: c.textSecondary, fontSize: 14 },
  more: { width: 48, alignItems: 'center', justifyContent: 'center' },
  moreLabel: { color: c.textSecondary, fontSize: 24 },
  empty: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  emptyTitle: { color: c.text, fontSize: 24, lineHeight: 32, fontWeight: '700' },
  footer: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
  main: { flex: 1 },
}));
