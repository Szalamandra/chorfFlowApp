// Puts the chords of a recording above the words. See "Recordings: chords above the words" in PLAN.md.
import { splitLetters } from '@/music/graphemes';
import type { Tap, Timing } from '@/practice/timeline';
import type { Block, Chord, LyricLine, SongDoc } from '@/song/schema';
import { isHungarian, syllableStarts } from '@/song/syllables';

import { chordNamer, simplify, type Span } from './chords';
import type { Sung } from './lines';
import { wordsOf } from './words';

export type Choices = {
  /** Only the root, minor and 7. */
  simple: boolean;
  /** Lines that already have chords get the new ones. */
  replace: boolean;
  /** The key to write into the song, if it has none. */
  key?: string | undefined;
};

export type Draft = {
  song: SongDoc;
  timing: Timing;
  /** Lines with a time that has to be checked. */
  unsure: string[];
  /** Lines without a time. */
  missing: string[];
  /** Lines that were tapped, so that nothing is known about their syllables. */
  spread: string[];
};

/** How much later a syllable may begin than its chord, in seconds. */
const NEAR = 0.25;
/** A chord that changes this short before a line belongs to that line. */
const LEAD = 1;
const LONG_PAUSE = 8;
const MANY_CHORDS = 3;
const SYLLABLE = 0.3;

/** A chord with its place in a line, and when it sounds. */
type Placed = { at: number; time: number; name: string; chord: Chord };
type NamedSpan = { from: number; to: number; name: string; chord: Chord };

const PARTS = {
  english: { intro: 'Intro', between: 'Interlude', outro: 'Outro' },
  hungarian: { intro: 'Bevezető', between: 'Közjáték', outro: 'Befejezés' },
};

const isSingable = (block: Block): block is LyricLine => block.type === 'lyric' && wordsOf(block.text).length > 0;
const isMusic = (block: Block) => block.type !== 'lyric' || (block.text.trim() === '' && block.chords.length > 0);

const withoutRepeats = (placed: readonly Placed[]) => placed.filter(({ name }, i) => name !== placed[i - 1]?.name);

/** When each syllable of a line begins. A line that was only tapped has them at even distances. */
function syllableTimes(text: string, { from, letters }: Sung, next: number, hungarian: boolean): { at: number; time: number }[] {
  const all = splitLetters(text);
  const starts = syllableStarts(all, hungarian);
  // The first chord always stands at the very start, also above a word without a vowel.
  starts[0] = 0;
  if (letters.length === 0) {
    const step = Math.min(SYLLABLE, Math.max(0, next - from) / starts.length);
    return starts.map((at, n) => ({ at, time: from + n * step }));
  }
  return starts.flatMap((at, n) => {
    const heard = letters.find((letter) => letter.at >= at && letter.at < (starts[n + 1] ?? all.length));
    return n === 0 ? [{ at, time: from }] : heard ? [{ at, time: heard.time }] : [];
  });
}

/** The chords above one line, for one time that it is sung, and those that follow it without words. */
function chordsOfPass(spans: readonly NamedSpan[], syllables: readonly { at: number; time: number }[], { length, last, next, isLast }: { length: number; last: number; next: number; isLast: boolean }) {
  const from = syllables[0]!.time;
  const above = new Map<number, { time: number; span: NamedSpan }>();
  const after: NamedSpan[] = [];
  for (const span of spans) {
    if (span.to <= from || span.from >= next) continue;
    if (span.from > last + NEAR) {
      if (isLast || span.from < next - LEAD) after.push(span);
      continue;
    }
    const sung = Math.max(0, syllables.findLastIndex(({ time }) => time <= span.from + 1e-6));
    const wait = (syllables[sung + 1]?.time ?? Infinity) - span.from;
    const n = wait <= NEAR && wait < span.from - syllables[sung]!.time ? sung + 1 : sung;
    const { at, time: begins } = syllables[n]!;
    const other = above.get(at)?.span;
    const sounds = (one: NamedSpan) => Math.min(one.to, next) - Math.max(one.from, begins);
    if (!other || sounds(span) >= sounds(other)) above.set(at, { time: Math.max(from, span.from), span });
  }
  const placed = [...above].map(([at, { time, span }]): Placed => ({ at, time, name: span.name, chord: span.chord }));
  const isOwnLine = after.length > 0 && (next - last > LONG_PAUSE || after.length >= MANY_CHORDS);
  const atEnd = isOwnLine ? [] : after.map((span): Placed => ({ at: length, time: span.from, name: span.name, chord: span.chord }));
  return { placed: withoutRepeats([...placed, ...atEnd]), after: isOwnLine ? after : [] };
}

/** The chords that count for a line: the most frequent ones, and in a tie the first ones. */
function mostFrequent(passes: readonly { placed: Placed[]; sung: Sung }[]): Placed[] {
  const sure = passes.filter(({ sung }) => !sung.unsure);
  const counts = new Map<string, { placed: Placed[]; count: number }>();
  for (const { placed } of sure.length > 0 ? sure : passes) {
    const names = placed.map(({ name }) => name).join(' ');
    counts.set(names, { placed: counts.get(names)?.placed ?? placed, count: (counts.get(names)?.count ?? 0) + 1 });
  }
  return [...counts.values()].reduce((best, one) => (one.count > best.count ? one : best)).placed;
}

/**
 * The song with the chords of its recording, and its times. Nothing else changes. `sung` is in the order of the
 * recording, and `end` is its length in seconds.
 */
export function makeDraft(song: SongDoc, sung: readonly Sung[], heard: readonly Span[], end: number, choices: Choices, newId: () => string): Draft {
  const hungarian = isHungarian(song);
  const key = song.meta.key ?? choices.key;
  const nameOf = chordNamer(song, key);
  const spans = (choices.simple ? simplify(heard) : heard).map(({ from, to, ...span }): NamedSpan => {
    const chord = nameOf(span);
    return { from, to, chord, name: 'root' in chord ? chord.root + chord.suffix : '' };
  });
  const blocks = song.sections.flatMap((section) => section.blocks);
  const lines = new Map(blocks.filter(isSingable).map((line) => [line.id, line]));
  const passes = sung.flatMap((one, i) => {
    const line = lines.get(one.line);
    if (!line) return [];
    const next = sung[i + 1]?.from ?? Math.max(end, one.to);
    const length = splitLetters(line.text).length;
    const syllables = syllableTimes(line.text, one, next, hungarian);
    const last = one.letters.length > 0 ? one.to : syllables.at(-1)!.time;
    return [{ sung: one, line, next, length, syllables, ...chordsOfPass(spans, syllables, { length, last, next, isLast: i === sung.length - 1 }) }];
  });

  // The chords of each line that is sung.
  const marks = new Map<string, LyricLine['chords']>();
  for (const [id, line] of lines) {
    const own = passes.filter((pass) => pass.line === line);
    if (own.length === 0) continue;
    const found = line.chords.length === 0 || choices.replace ? mostFrequent(own) : [];
    marks.set(id, found.length > 0 ? found.map(({ at, chord }) => ({ id: newId(), at, chord })) : line.chords);
  }

  // The parts without words: where they are, and the lines that are added for them.
  const names = PARTS[hungarian ? 'hungarian' : 'english'];
  const added = new Map<string, LyricLine>();
  const singable = blocks.filter(isSingable);
  const partAt = (place: string, chords: readonly NamedSpan[]): { line: string; chords: readonly { id: string; name: string }[] } => {
    const from = place === 'intro' ? -1 : blocks.findIndex(({ id }) => id === (place === 'outro' ? singable.at(-1)?.id : place));
    const rest = blocks.slice(from + 1);
    const until = rest.findIndex(isSingable);
    const there = rest.slice(0, until < 0 ? rest.length : until).find(isMusic);
    if (there) return { line: there.id, chords: [] };
    const line = added.get(place) ?? { type: 'lyric', id: newId(), text: '', chords: chords.map(({ chord }) => ({ id: newId(), at: 0, chord })) };
    added.set(place, line);
    return { line: line.id, chords: line.chords.map(({ id, chord }) => ({ id, name: 'root' in chord ? chord.root + chord.suffix : '' })) };
  };

  const taps: Tap[] = [];
  const tapPart = (place: string, chords: readonly NamedSpan[]) => {
    const part = partAt(place, chords);
    // The chords only get times when they are the same as the ones that were written.
    const same = part.chords.length === chords.length && part.chords.every(({ name }, i) => name === chords[i]!.name);
    chords.forEach((span, i) => {
      if (i === 0) taps.push({ at: span.from, line: part.line, ...(same && { chord: part.chords[0]!.id }) });
      else if (same) taps.push({ at: span.from, chord: part.chords[i]!.id });
    });
  };

  const first = passes[0]?.sung.from ?? 0;
  const before = spans.filter(({ from }) => from < first - LEAD);
  if (before.length > 0 && (first > LONG_PAUSE || before.length >= MANY_CHORDS)) tapPart('intro', before);
  passes.forEach(({ sung: { from }, line, next, length, syllables, placed, after }, i) => {
    const chords = (marks.get(line.id) ?? []).flatMap((mark): { at: number; chord: string; place: number }[] => {
      if ('text' in mark.chord) return [];
      const name = mark.chord.root + mark.chord.suffix;
      const own = placed.find((one) => one.at === mark.at && one.name === name);
      if (mark.at >= length) return own ? [{ at: own.time, chord: mark.id, place: mark.at }] : [];
      const time = own?.time ?? syllables.findLast(({ at }) => at <= mark.at)?.time ?? from;
      return [{ at: time, chord: mark.id, place: mark.at }];
    });
    const opening = chords.find(({ place }) => place === 0);
    taps.push({ at: from, line: line.id, ...(opening && { chord: opening.chord }) });
    let last = from;
    for (const { at, chord } of chords.toSorted((a, b) => a.place - b.place)) {
      if (chord === opening?.chord) continue;
      last = Math.min(next, Math.max(last, at));
      taps.push({ at: last, chord });
    }
    if (after.length > 0) tapPart(i === passes.length - 1 ? 'outro' : line.id, after);
  });

  const named = (label: string, line: LyricLine) => ({ id: newId(), label, blocks: [line] });
  const sections = song.sections.flatMap((section) => {
    const last = section.blocks.findLast(isSingable)?.id;
    const between = last === undefined ? undefined : added.get(last);
    const changed = section.blocks.flatMap((block): Block[] => {
      const chords = marks.get(block.id);
      const line = block.type === 'lyric' && chords && chords !== block.chords ? { ...block, chords } : block;
      const below = block.id === last ? undefined : added.get(block.id);
      return below ? [line, below] : [line];
    });
    const own = changed.some((block, i) => block !== section.blocks[i]) ? { ...section, blocks: changed } : section;
    return between ? [own, named(names.between, between)] : [own];
  });
  const [intro, outro] = [added.get('intro'), added.get('outro')];
  if (intro) sections.unshift(named(names.intro, intro));
  if (outro) sections.push(named(names.outro, outro));

  const missing = singable.flatMap(({ id }) => (passes.some(({ line }) => line.id === id) ? [] : [id]));
  const idsOf = (test: (one: Sung) => boolean) => [...new Set(passes.filter((pass) => test(pass.sung)).map(({ line }) => line.id))];
  return {
    song: { ...song, meta: key === undefined ? song.meta : { ...song.meta, key }, sections },
    timing: { taps: taps.toSorted((a, b) => a.at - b.at), end: Math.max(end, taps.at(-1)?.at ?? 0), skipped: missing, recorded: true },
    unsure: idsOf(({ unsure }) => unsure),
    missing,
    spread: idsOf(({ letters }) => letters.length === 0),
  };
}
