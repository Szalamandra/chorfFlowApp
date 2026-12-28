import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FixedText } from '@/components/fixed-text';
import { Icon } from '@/components/icon';
import { Loading } from '@/components/loading';
import { Note } from '@/components/note';
import { Problem } from '@/components/problem';
import { SearchField } from '@/components/search-field';
import { orderSongs } from '@/pdf/content';
import { notSaved } from '@/problem';
import { useSettings } from '@/settings/settings-context';
import { searchSongs } from '@/song/search';
import { getStorage } from '@/storage/expo-database';
import { useLoaded } from '@/storage/use-loaded';
import { themed, useColors } from '@/theme';

const listSongs = async () => orderSongs(await (await getStorage()).songs.list(), 'az');

/** Every song of the library, to tick the ones for the songbook. */
export default function SongbookSongsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const { bottom, left, right } = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const { songbook } = settings;
  const { data: library, problem: unread, reload } = useLoaded(listSongs);
  // Kept here as well, so that quick taps never wait for the settings to be saved.
  const [ticked, setTicked] = useState(songbook.songs);
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // A song that was deleted since then doesn't count.
  const ids = library && new Set(library.map(({ id }) => id));
  const chosen = ids ? ticked.filter((id) => ids.has(id)) : ticked;
  const choose = (songs: string[]) => {
    setTicked(songs);
    update({ songbook: { ...songbook, songs } }).catch((error: unknown) => setProblem(notSaved(error)));
  };

  const found = searchSongs(library ?? [], query);
  const places = new Map(chosen.map((id, i) => [id, i + 1]));
  const missing = found.filter(({ id }) => !places.has(id)).map(({ id }) => id);
  const foundIds = new Set(found.map(({ id }) => id));

  return (
    <View style={[styles.page, { paddingLeft: left, paddingRight: right }]}>
      <Stack.Screen options={{ title: 'Choose songs' }} />
      <SearchField value={query} onChange={setQuery} />
      <View style={styles.tools}>
        <Text style={styles.count}>{`${chosen.length} chosen`}</Text>
        {found.length > 0 &&
          (missing.length > 0 ? (
            <Button small label={query.trim() ? `Choose these ${found.length}` : `Choose all ${found.length}`} onPress={() => choose([...chosen, ...missing])} />
          ) : (
            <Button small label={query.trim() ? 'Clear these' : 'Clear all'} onPress={() => choose(chosen.filter((id) => !foundIds.has(id)))} />
          ))}
      </View>
      {problem && <View style={styles.notice}><Note kind="danger">{problem}</Note></View>}
      {unread && <View style={styles.notice}><Problem text={`Your songs could not be loaded. Details: ${unread}`} retry={reload} /></View>}
      <FlatList
        data={found}
        keyExtractor={(song) => song.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={!library ? unread ? undefined : <Loading /> : <Note>{query.trim() ? `No song matches “${query.trim()}”.` : 'There are no songs in the library yet.'}</Note>}
        renderItem={({ item: { id, title, artist } }) => {
          const place = places.get(id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: place !== undefined }}
              aria-checked={place !== undefined}
              style={styles.song}
              onPress={() => choose(place === undefined ? [...chosen, id] : chosen.filter((other) => other !== id))}>
              <View style={[styles.box, place !== undefined && styles.ticked]}>
                {place !== undefined &&
                  (songbook.order === 'chosen' ? <FixedText style={styles.place}>{place}</FixedText> : <Icon name="check" size={20} color={colors.onAccent} />)}
              </View>
              <View style={styles.words}>
                <Text style={styles.title} numberOfLines={2}>{title}</Text>
                {artist && <Text style={styles.artist} numberOfLines={1}>{artist}</Text>}
              </View>
            </Pressable>
          );
        }}
      />
      <View style={[styles.footer, { paddingBottom: 12 + bottom }]}>
        <Button label="Done" kind="main" onPress={() => (router.canGoBack() ? router.back() : router.replace('/songbook'))} />
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, paddingHorizontal: 16 },
  count: { flex: 1, color: c.text, fontSize: 17 },
  notice: { paddingHorizontal: 16, paddingBottom: 8 },
  list: { paddingHorizontal: 16, paddingBottom: 16 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border },
  box: { minWidth: 32, height: 32, paddingHorizontal: 4, borderRadius: 9, borderWidth: 2, borderColor: c.textSecondary, alignItems: 'center', justifyContent: 'center' },
  ticked: { backgroundColor: c.accent, borderColor: c.accent },
  place: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
  words: { flex: 1, gap: 2 },
  title: { color: c.text, fontSize: 17, lineHeight: 23, fontWeight: '600' },
  artist: { color: c.textSecondary, fontSize: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
}));
