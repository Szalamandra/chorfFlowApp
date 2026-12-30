// Makes a song out of a music file, or adds the file to one. See "Music files" in PLAN.md.
import { produce } from 'immer';

import { formatKey, type ChordNaming } from '@/music/chord';
import { movePiano } from '@/music/transpose';
import { EMPTY_FORM, type DetailsForm } from '@/song/details';
import type { Section, SongDoc } from '@/song/schema';

import type { Score } from './score';

const oneLine = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/** The details of a new song, for its form. */
export function detailsFrom({ title, composer, key, bpm, bars }: Score, fileName: string, naming: ChordNaming): DetailsForm {
  const speed = Math.round(bpm ?? 0);
  const { beats, unit } = bars[0]?.timeSignature ?? { beats: 4, unit: 4 };
  return {
    ...EMPTY_FORM,
    kind: 'instrumental',
    title: oneLine(title) || oneLine(fileName.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/_/g, ' ')),
    artist: oneLine(composer),
    key: key ? formatKey(key, naming) : '',
    bpm: speed >= 20 && speed <= 400 ? String(speed) : '',
    timeSignature: `${beats}/${unit}`,
  };
}

/** Only the beginning, for the preview. */
export function firstBars(sections: readonly Section[], most: number): Section[] {
  let left = most;
  return sections.flatMap((section) => {
    const blocks = section.blocks.flatMap((block) => {
      if (block.type !== 'piano' || left <= 0) return [];
      const measures = block.measures.slice(0, left);
      left -= measures.length;
      return [{ ...block, measures }];
    });
    return blocks.length > 0 ? [{ ...section, blocks }] : [];
  });
}

/** Adds the notes to a song that is shown `transpose` half tones higher than it is stored. */
export function addImported(song: SongDoc, chosenId: string | null, sections: readonly Section[], transpose: number): SongDoc {
  const stored = sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => (block.type === 'piano' ? movePiano(block, -transpose) : block)) }));
  return produce(song, (draft) => {
    const at = draft.sections.findIndex(({ id, blocks }) => id === chosenId || blocks.some((block) => block.id === chosenId));
    const [only, ...others] = stored;
    const blocks = draft.sections[at]?.blocks;
    if (blocks && only && others.length === 0 && only.label === '') {
      const above = blocks.findIndex(({ id }) => id === chosenId);
      blocks.splice(above < 0 ? blocks.length : above + 1, 0, ...only.blocks);
    } else draft.sections.splice(at < 0 ? draft.sections.length : at + 1, 0, ...stored);
  });
}
