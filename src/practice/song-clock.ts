// How the time of a song is known, and how long it takes. See "Practice" in PLAN.md.
import type { PracticePrefs } from '@/settings/prefs';
import type { SongDoc } from '@/song/schema';
import { shownItems, type ShownItem, type ShownSection } from '@/song/shown';

import { barSeconds, estimateLength, SECONDS_PER_LINE } from './length';
import { barShares, evenShares, hasRepeats, sharedTime, tappedShares, type Clock, type Share, type Stop, type Timing } from './timeline';
import type { LineBox } from './scroll';

/** The bars of an item, or null for words. */
export const barsOf = (item: ShownItem) => (item.kind === 'tab' ? item.tab : item.kind === 'piano' ? item.piano : item.kind === 'chart' ? item.chart : null);

/** The lines of the song that an item shows. */
export const linesOf = (item: ShownItem): string[] => (item.kind === 'typed' ? item.lines.map(({ id }) => id) : [item.id]);

/** How long an item counts in an estimate. */
export function itemSeconds(item: ShownItem, bpm: number | undefined): number {
  const bars = barsOf(item);
  return bars ? barSeconds(bars, bpm) : SECONDS_PER_LINE;
}

export type SongClock = {
  clock: Clock;
  timing: Timing | null;
  /** The IDs of all lines of the song, from top to bottom, also of hidden ones. */
  order: readonly string[];
  /** How long the song takes, in seconds. */
  length: number;
  /** The length is a guess of the app. */
  estimated: boolean;
  /** How much longer the song takes than its bars or its taps say. Above 1 is slower. A song that scrolls evenly has no speed of its own, so it has 1. */
  pace: number;
  /** The length as it was tapped, or null. */
  tapped: number | null;
  /** Lines are played more than once. */
  hasRepeats: boolean;
  repeats: boolean;
};

/** Every item as one line, wherever it is on the page. */
export const songStops = (items: readonly ShownItem[], bpm: number | undefined): Stop[] =>
  items.map((item) => ({ id: item.id, lines: linesOf(item), weight: itemSeconds(item, bpm), bars: [], chords: [] }));

/** The IDs of all lines of a song, from top to bottom. */
export const lineOrder = (song: SongDoc) => song.sections.flatMap(({ blocks }) => blocks.map(({ id }) => id));

export function sharesOf({ clock, timing, order }: Pick<SongClock, 'clock' | 'timing' | 'order'>, stops: readonly Stop[], lines: readonly LineBox[]): Share[] {
  if (clock === 'taps' && timing) return tappedShares(stops, order, timing);
  return clock === 'bars' ? barShares(stops) : evenShares(lines);
}

/** `repeats` is the choice in the settings, for a song without its own. */
export function songClock(song: SongDoc, sections: readonly ShownSection[], practice: PracticePrefs, repeats: boolean): SongClock {
  const items = sections.flatMap(({ lines }) => shownItems(lines));
  const { bpm } = song.meta;
  const order = lineOrder(song);
  const goesBack = practice.repeats ?? repeats;

  if (practice.timing && practice.follow) {
    const shares = tappedShares(songStops(items, bpm), order, practice.timing);
    const tapped = sharedTime(shares, goesBack);
    if (tapped > 0) return { clock: 'taps', timing: practice.timing, order, length: tapped * practice.pace, estimated: false, pace: practice.pace, tapped, hasRepeats: hasRepeats(shares), repeats: goesBack };
  }

  const words = items.filter((item) => barsOf(item) === null).length;
  const seconds = items.reduce((sum, item) => sum + (barsOf(item) ? itemSeconds(item, bpm) : 0), 0);
  const onlyBars = words === 0;
  // With a BPM, the length of bars is known, and rounding it would change their speed.
  const length = practice.seconds ?? (onlyBars && bpm && seconds > 0 ? seconds : estimateLength(words, seconds));
  return {
    clock: onlyBars ? 'bars' : 'height',
    timing: null,
    order,
    length,
    pace: onlyBars && seconds > 0 ? length / seconds : 1,
    estimated: practice.seconds === null,
    tapped: null,
    hasRepeats: false,
    repeats: goesBack,
  };
}
