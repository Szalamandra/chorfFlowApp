const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Finds songs by words in the title or artist, in any order. Accents and capitals don't matter. */
export function searchSongs<Song extends { title: string; artist: string | null }>(songs: readonly Song[], query: string): Song[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return songs.filter((song) => {
    const text = plain(`${song.title} ${song.artist ?? ''}`);
    return words.every((word) => text.includes(word));
  });
}
