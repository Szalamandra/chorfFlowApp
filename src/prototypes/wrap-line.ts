// Phase 0 prototype. The real layout function is written, with tests, in Phase 1.

export type PlacedChord = { at: number; name: string };
export type Segment = { chord: string | null; text: string };
/** Segments that must stay together on one row. */
export type Word = Segment[];

type SegmenterLike = { segment(text: string): Iterable<{ segment: string }> };
type SegmenterConstructor = new (locale?: string, options?: { granularity: 'grapheme' }) => SegmenterLike;

const NativeSegmenter = (Intl as unknown as { Segmenter?: SegmenterConstructor }).Segmenter;
export const hasNativeSegmenter = NativeSegmenter !== undefined;

export function splitGraphemes(text: string): string[] {
  const normalized = text.normalize('NFC');
  if (!NativeSegmenter) return Array.from(normalized);
  const segmenter = new NativeSegmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(normalized), (part) => part.segment);
}

export function wrapLine(text: string, chords: readonly PlacedChord[]): Word[] {
  const letters = splitGraphemes(text);
  const chordsAt = new Map<number, string[]>();
  for (const chord of chords) {
    const at = Math.max(0, Math.min(chord.at, letters.length));
    chordsAt.set(at, [...(chordsAt.get(at) ?? []), chord.name]);
  }

  const words: Word[] = [];
  let word: Word = [];
  let segment: Segment | null = null;

  const closeSegment = () => {
    if (segment) word.push(segment);
    segment = null;
  };
  const closeWord = () => {
    closeSegment();
    if (word.length > 0) words.push(word);
    word = [];
  };

  for (let i = 0; i <= letters.length; i++) {
    const here = chordsAt.get(i) ?? [];
    here.forEach((name, index) => {
      closeSegment();
      segment = { chord: name, text: '' };
      // Several chords on one spot: all but the last stand alone, so a row can break between them.
      if (index < here.length - 1) closeWord();
    });

    const letter = letters[i];
    if (letter === undefined) break;
    const isSpace = /^\s$/.test(letter);
    const current: Segment = segment ?? { chord: null, text: '' };
    // A non-breaking space keeps its width at the end of a text element.
    current.text += isSpace ? '\u00A0' : letter;
    segment = current;
    if (isSpace) closeWord();
  }
  closeWord();
  return words;
}
