// Phase 1 only: the sample song with the user's edits and settings, shared by the test page and the PDF prototype.
import type { ChordNaming } from '@/music/chord';
import { lyricsSample } from '@/song/samples';
import type { SongDoc } from '@/song/schema';
import { getStorage } from '@/storage/expo-database';

export type ShownSong = { song: SongDoc; transpose: number; fontSize: number; naming: ChordNaming };

export async function loadShownSong(): Promise<ShownSong> {
  const { songs, prefs } = await getStorage();
  let stored = await songs.load(lyricsSample.id);
  if (stored.status === 'missing') {
    await songs.save(lyricsSample);
    stored = { status: 'ok', song: lyricsSample };
  }
  if (stored.status !== 'ok') throw new Error(stored.status === 'invalid' ? stored.problem : 'Saved by a newer version.');
  const view = await prefs.loadSongView(lyricsSample.id);
  return { song: stored.song, ...view, naming: (await prefs.loadApp()).chordNaming };
}
