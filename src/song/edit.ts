// Every change the editor can make. See "Splitting and joining lines", "Placing chords" and "Lines and
// sections" in PLAN.md. Each function gives back a new song, or the same one if nothing can be changed.
import { produce } from 'immer';

import { editLineText } from '@/music/edit-line';
import { countLetters, splitLetters } from '@/music/graphemes';

import { freshBar, type NewId } from './edit-bars';
import type { Block, Chord, LyricLine, Section, SongDoc } from './schema';

export type Direction = -1 | 1;
type Mark = LyricLine['chords'][number];

export function findLine(song: SongDoc, id: string | null): LyricLine | undefined {
  for (const { blocks } of song.sections) for (const block of blocks) if (block.id === id && block.type === 'lyric') return block;
  return undefined;
}

/** The section with this ID, or the one that holds this block. */
export function findSection(song: SongDoc, id: string | null): Section | undefined {
  return song.sections.find((section) => section.id === id || section.blocks.some((block) => block.id === id));
}

const findChordLine = (song: SongDoc, chordId: string) =>
  song.sections.flatMap((s) => s.blocks).find((b): b is LyricLine => b.type === 'lyric' && b.chords.some((mark) => mark.id === chordId));

const inOrder = (chords: Mark[]) => chords.toSorted((a, b) => a.at - b.at);
const isSpace = (letter: string | undefined) => letter !== undefined && letter.trim() === '';

/** Where words start, and the end of the line. */
export function chordPlaces(text: string): number[] {
  const letters = splitLetters(text);
  return [...letters.flatMap((letter, i) => (!isSpace(letter) && (i === 0 || isSpace(letters[i - 1])) ? [i] : [])), letters.length];
}

function changeLine(song: SongDoc, id: string | undefined, change: (line: LyricLine) => LyricLine): SongDoc {
  return produce(song, (draft) => {
    for (const section of draft.sections) {
      const i = section.blocks.findIndex((block) => block.id === id);
      const line = findLine(song, id ?? null);
      if (i >= 0 && line) section.blocks[i] = change(line);
    }
  });
}

export function changeLineText(song: SongDoc, lineId: string, text: string, cursor?: number): SongDoc {
  const line = findLine(song, lineId);
  if (!line || line.text === text.normalize('NFC')) return song;
  return changeLine(song, lineId, () => editLineText(line, text, cursor));
}

export function renameSection(song: SongDoc, sectionId: string, label: string): SongDoc {
  return produce(song, (draft) => {
    const section = draft.sections.find(({ id }) => id === sectionId);
    if (section) section.label = label.normalize('NFC');
  });
}

export function addLine(song: SongDoc, sectionId: string, newId: NewId): SongDoc {
  return produce(song, (draft) => {
    draft.sections.find(({ id }) => id === sectionId)?.blocks.push({ type: 'lyric', id: newId(), text: '', chords: [] });
  });
}

export function addSections(song: SongDoc, sections: Section[]): SongDoc {
  return sections.length === 0 ? song : { ...song, sections: [...song.sections, ...sections] };
}

export function splitLine(song: SongDoc, lineId: string, at: number, newId: NewId): SongDoc {
  const line = findLine(song, lineId);
  if (!line) return song;
  const letters = splitLetters(line.text);
  const cut = Math.max(0, Math.min(at, letters.length));
  const upper = splitLetters(letters.slice(0, cut).join('').trimEnd());
  const rest = letters.slice(cut).join('');
  const lower = rest.trimStart();
  const start = letters.length - countLetters(lower);

  const stays = ({ at: place }: Mark) => lower === '' || place < cut;
  const above: LyricLine = {
    ...line,
    text: upper.join(''),
    chords: line.chords.filter(stays).map((mark) => ({ ...mark, at: Math.min(mark.at, upper.length) })),
  };
  const below: LyricLine = {
    type: 'lyric',
    id: newId(),
    text: lower,
    chords: line.chords.filter((mark) => !stays(mark)).map((mark) => ({ ...mark, at: Math.max(0, mark.at - start) })),
  };
  return produce(song, (draft) => {
    for (const { blocks } of draft.sections) {
      const i = blocks.findIndex(({ id }) => id === lineId);
      if (i >= 0) blocks.splice(i, 1, above, below);
    }
  });
}

/** The line that this one would be joined to. */
export function lineAbove(song: SongDoc, lineId: string): LyricLine | undefined {
  const blocks = findSection(song, lineId)?.blocks ?? [];
  const above = blocks[blocks.findIndex(({ id }) => id === lineId) - 1];
  return above?.type === 'lyric' ? above : undefined;
}

export function joinLine(song: SongDoc, lineId: string): SongDoc {
  const lower = findLine(song, lineId);
  const upper = lineAbove(song, lineId);
  if (!upper || !lower) return song;
  const space = upper.text !== '' && lower.text !== '' && !/\s$/u.test(upper.text) && !/^\s/u.test(lower.text) ? ' ' : '';
  const text = upper.text + space + lower.text;
  const end = countLetters(upper.text);
  const start = end + space.length;
  const firstLetter = start + countLetters(lower.text) - countLetters(lower.text.trimStart());
  const joined: LyricLine = {
    ...upper,
    text,
    chords: [
      ...inOrder(upper.chords).map((mark) => (mark.at === end && lower.text.trim() !== '' ? { ...mark, at: firstLetter } : mark)),
      ...inOrder(lower.chords).map((mark) => ({ ...mark, at: start + mark.at })),
    ],
  };
  return produce(song, (draft) => {
    for (const { blocks } of draft.sections) {
      const i = blocks.findIndex(({ id }) => id === lineId);
      if (i > 0) blocks.splice(i - 1, 2, { ...joined, chords: inOrder(joined.chords) });
    }
  });
}

/** Puts a chord after those that are already in the same place. */
function place(line: LyricLine, mark: Mark): LyricLine {
  const at = Math.max(0, Math.min(mark.at, countLetters(line.text)));
  return { ...line, chords: inOrder([...line.chords.filter(({ id }) => id !== mark.id), { ...mark, at }]) };
}

export function addChord(song: SongDoc, lineId: string, at: number, chord: Chord, newId: NewId): SongDoc {
  return changeLine(song, lineId, (line) => place(line, { id: newId(), at, chord }));
}

export function replaceChord(song: SongDoc, chordId: string, chord: Chord): SongDoc {
  const line = findChordLine(song, chordId);
  const old = line?.chords.find(({ id }) => id === chordId)?.chord;
  if (!line || JSON.stringify(old) === JSON.stringify(chord)) return song;
  return changeLine(song, line.id, () => ({
    ...line,
    chords: line.chords.map((mark) => (mark.id === chordId ? { ...mark, chord } : mark)),
  }));
}

export function deleteChord(song: SongDoc, chordId: string): SongDoc {
  return changeLine(song, findChordLine(song, chordId)?.id, (line) => ({ ...line, chords: line.chords.filter(({ id }) => id !== chordId) }));
}

export function moveChord(song: SongDoc, chordId: string, at: number): SongDoc {
  const line = findChordLine(song, chordId);
  const mark = line?.chords.find(({ id }) => id === chordId);
  if (!line || !mark || mark.at === at) return song;
  return changeLine(song, line.id, () => place(line, { ...mark, at }));
}

export function stepChord(song: SongDoc, chordId: string, direction: Direction): SongDoc {
  const line = findChordLine(song, chordId);
  const chords = inOrder(line?.chords ?? []);
  const i = chords.findIndex(({ id }) => id === chordId);
  const mark = chords[i];
  if (!line || !mark) return song;
  if (line.text.trim() !== '') {
    const places = chordPlaces(line.text);
    const next = direction > 0 ? places.find((at) => at > mark.at) : places.findLast((at) => at < mark.at);
    return next === undefined ? song : moveChord(song, chordId, next);
  }
  const neighbour = chords[i + direction];
  if (!neighbour) return song;
  chords[i] = { ...neighbour, at: mark.at };
  chords[i + direction] = { ...mark, at: neighbour.at };
  return changeLine(song, line.id, () => ({ ...line, chords }));
}

const isGone = ({ label, blocks }: Section) => label.trim() === '' && blocks.length === 0;

/** Moves a line or a section one place up or down. */
export function move(song: SongDoc, id: string, direction: Direction): SongDoc {
  return produce(song, (draft) => {
    const s = draft.sections.findIndex((section) => section.id === id || section.blocks.some((block) => block.id === id));
    const section = draft.sections[s];
    const beside = draft.sections[s + direction];
    if (!section) return;
    if (section.id === id) {
      if (beside) [draft.sections[s], draft.sections[s + direction]] = [beside, section];
      return;
    }
    const b = section.blocks.findIndex((block) => block.id === id);
    const [block, neighbour] = [section.blocks[b], section.blocks[b + direction]];
    if (!block) return;
    if (neighbour) {
      [section.blocks[b], section.blocks[b + direction]] = [neighbour, block];
    } else if (beside) {
      section.blocks.splice(b, 1);
      if (direction < 0) beside.blocks.push(block);
      else beside.blocks.unshift(block);
      if (isGone(section)) draft.sections.splice(s, 1);
    }
  });
}

function copyBlock(block: Block, newId: NewId): Block {
  if (block.type === 'lyric') return { ...block, id: newId(), chords: block.chords.map((mark) => ({ ...mark, id: newId() })) };
  // Told apart only for TypeScript: each kind keeps its own kind of bars.
  if (block.type === 'tab') return { ...block, id: newId(), measures: block.measures.map((bar) => freshBar(bar, newId)) };
  if (block.type === 'piano') return { ...block, id: newId(), measures: block.measures.map((bar) => freshBar(bar, newId)) };
  return { ...block, id: newId(), measures: block.measures.map((bar) => freshBar(bar, newId)) };
}

/** Puts a copy of a line or a section directly below it. */
export function copy(song: SongDoc, id: string, newId: NewId): SongDoc {
  const sections = song.sections.flatMap((section) => {
    if (section.id === id) return [section, { ...section, id: newId(), blocks: section.blocks.map((block) => copyBlock(block, newId)) }];
    if (!section.blocks.some((block) => block.id === id)) return [section];
    return [{ ...section, blocks: section.blocks.flatMap((block) => (block.id === id ? [block, copyBlock(block, newId)] : [block])) }];
  });
  return findSection(song, id) ? { ...song, sections } : song;
}

/** Deletes a line or a section. */
export function remove(song: SongDoc, id: string): SongDoc {
  return produce(song, (draft) => {
    const s = draft.sections.findIndex((section) => section.id === id || section.blocks.some((block) => block.id === id));
    const section = draft.sections[s];
    if (!section) return;
    const b = section.blocks.findIndex((block) => block.id === id);
    if (b >= 0) section.blocks.splice(b, 1);
    if (section.id === id || isGone(section)) draft.sections.splice(s, 1);
  });
}

/** Moves a block and everything below it into a new section. */
export function splitSection(song: SongDoc, blockId: string, newId: NewId): SongDoc {
  return produce(song, (draft) => {
    const s = draft.sections.findIndex((section) => section.blocks.some((block) => block.id === blockId));
    const section = draft.sections[s];
    const b = section?.blocks.findIndex((block) => block.id === blockId) ?? 0;
    if (section && b > 0) draft.sections.splice(s + 1, 0, { id: newId(), label: '', blocks: section.blocks.splice(b) });
  });
}

/** Puts the lines of a section at the end of the one above. */
export function joinSection(song: SongDoc, sectionId: string): SongDoc {
  return produce(song, (draft) => {
    const s = draft.sections.findIndex((section) => section.id === sectionId);
    const [above, section] = [draft.sections[s - 1], draft.sections[s]];
    if (!above || !section) return;
    above.blocks.push(...section.blocks);
    if (above.label.trim() === '') above.label = section.label;
    draft.sections.splice(s, 1);
  });
}
