import type { Chord, SongDoc } from './schema';

/** Every chord of a song in order, from above the words and from its charts. */
export const chordsOf = ({ sections }: Pick<SongDoc, 'sections'>): Chord[] =>
  sections.flatMap(({ blocks }) =>
    blocks.flatMap((block) => {
      if (block.type === 'lyric') return block.chords.map(({ chord }) => chord);
      return block.type === 'chart' ? block.measures.flatMap(({ chords }) => chords.map(({ chord }) => chord)) : [];
    }),
  );

/** The chords of a song, each once, the most used first. */
export function mostUsed(song: Pick<SongDoc, 'sections'>): Chord[] {
  const counts = new Map<string, { chord: Chord; count: number }>();
  for (const chord of chordsOf(song)) {
    const key = JSON.stringify(chord);
    counts.set(key, { chord, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 16).map(({ chord }) => chord);
}

/** The IDs of the chords above each line of words, by the ID of the line. */
export const chordIdsOf = ({ sections }: Pick<SongDoc, 'sections'>): Map<string, string[]> =>
  new Map(sections.flatMap(({ blocks }) => blocks.flatMap((block) => (block.type === 'lyric' ? [[block.id, block.chords.map(({ id }) => id)] as const] : []))));

/** The chords above each line of words that get a tap of their own. Marks such as "N.C." get none. */
export const chordTaps = ({ sections }: Pick<SongDoc, 'sections'>): Map<string, { id: string; at: number }[]> =>
  new Map(
    sections.flatMap(({ blocks }) =>
      blocks.flatMap((block) => (block.type === 'lyric' ? [[block.id, block.chords.flatMap(({ id, at, chord }) => ('root' in chord ? [{ id, at }] : []))] as const] : [])),
    ),
  );
