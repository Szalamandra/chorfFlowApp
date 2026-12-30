// The song document. This schema is the source of truth: see "Song model" in PLAN.md.
import { z } from 'zod';

import { countLetters } from '@/music/graphemes';

export const SCHEMA_VERSION = 4;
export const TICKS_PER_QUARTER = 480;

const id = z.string().min(1);
const wholeNumber = z.number().int();
const note = z.string().regex(/^[A-G][#b]?$/);

const chordSchema = z.union([
  z.strictObject({ root: note, suffix: z.string().max(40), bass: note.optional() }),
  z.strictObject({ text: z.string().min(1).max(40) }),
]);

const timeSignatureSchema = z.strictObject({
  beats: wholeNumber.min(1).max(32),
  unit: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8), z.literal(16)]),
});

const lyricLineSchema = z.strictObject({
  type: z.literal('lyric'),
  id,
  text: z.string().regex(/^[^\r\n]*$/, 'A lyric line cannot contain a line break.'),
  chords: z.array(z.strictObject({ id, at: wholeNumber.min(0), chord: chordSchema })),
});

const timing = { id, tick: wholeNumber.min(0), durationTicks: wholeNumber.min(1) };

const tabBlockSchema = z.strictObject({
  type: z.literal('tab'),
  id,
  timeSignature: timeSignatureSchema,
  tuning: z.array(wholeNumber.min(0).max(127)).min(1).max(12),
  measures: z.array(
    z.strictObject({
      id,
      notes: z.array(
        z.strictObject({
          ...timing,
          string: wholeNumber.min(1),
          fret: wholeNumber.min(0).max(24),
          /** How it follows the note before it on its string: as a hammer-on or pull-off, or as a slide. */
          link: z.enum(['slur', 'slide']).optional(),
        }),
      ),
    }),
  ),
});

const pianoBlockSchema = z.strictObject({
  type: z.literal('piano'),
  id,
  timeSignature: timeSignatureSchema,
  measures: z.array(
    z.strictObject({
      id,
      notes: z.array(
        z.strictObject({
          ...timing,
          midi: wholeNumber.min(0).max(127),
          hand: z.enum(['L', 'R']),
          /** Goes on in the next measure. See "Piano notes: held notes" in PLAN.md. */
          held: z.literal(true).optional(),
        }),
      ),
    }),
  ),
});

const chartBlockSchema = z.strictObject({
  type: z.literal('chart'),
  id,
  timeSignature: timeSignatureSchema,
  /** A chord has no length: see "Chord charts" in PLAN.md. */
  measures: z.array(z.strictObject({ id, chords: z.array(z.strictObject({ id, tick: wholeNumber.min(0), chord: chordSchema })) })),
});

export const songSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z.uuid(),
    meta: z.strictObject({
      title: z.string().trim().min(1),
      artist: z.string().optional(),
      kind: z.enum(['lyrics', 'instrumental']),
      key: z.string().regex(/^[A-G][#b]?m?$/).optional(),
      bpm: z.number().min(20).max(400).optional(),
      timeSignature: timeSignatureSchema,
      capo: wholeNumber.min(0).max(11),
      links: z.array(z.string().min(1)),
      notes: z.string(),
    }),
    sections: z.array(
      z.strictObject({
        id,
        label: z.string(),
        blocks: z.array(z.discriminatedUnion('type', [lyricLineSchema, tabBlockSchema, pianoBlockSchema, chartBlockSchema])),
      }),
    ),
  })
  .superRefine((song, context) => {
    const seen = new Set<string>();
    const claim = (value: string) => {
      if (seen.has(value)) context.addIssue({ code: 'custom', message: `The ID "${value}" is used twice.` });
      seen.add(value);
    };

    for (const section of song.sections) {
      claim(section.id);
      for (const block of section.blocks) {
        claim(block.id);
        if (block.type === 'lyric') {
          const length = countLetters(block.text);
          for (const mark of block.chords) {
            claim(mark.id);
            if (mark.at > length) context.addIssue({ code: 'custom', message: `A chord is outside the line "${block.text}".` });
          }
          continue;
        }
        const measureLength = ticksPerMeasure(block.timeSignature);
        if (block.type === 'chart') {
          for (const { id: measureId, chords } of block.measures) {
            claim(measureId);
            for (const mark of chords) {
              claim(mark.id);
              if (mark.tick >= measureLength) context.addIssue({ code: 'custom', message: 'A chord is outside its measure.' });
            }
            if (new Set(chords.map(({ tick }) => tick)).size < chords.length) context.addIssue({ code: 'custom', message: 'Two chords start at the same time.' });
          }
          continue;
        }
        for (const measure of block.measures) {
          claim(measure.id);
          for (const n of measure.notes) {
            claim(n.id);
            if (n.tick + n.durationTicks > measureLength)
              context.addIssue({ code: 'custom', message: 'A note is longer than its measure.' });
            if (block.type === 'tab' && 'string' in n && n.string > block.tuning.length)
              context.addIssue({ code: 'custom', message: `There is no string ${n.string}.` });
          }
        }
      }
    }
  });

export type SongDoc = z.infer<typeof songSchema>;
export type Section = SongDoc['sections'][number];
export type Block = Section['blocks'][number];
export type LyricLine = Extract<Block, { type: 'lyric' }>;
export type TabBlock = Extract<Block, { type: 'tab' }>;
export type PianoBlock = Extract<Block, { type: 'piano' }>;
export type ChartBlock = Extract<Block, { type: 'chart' }>;
export type Chord = z.infer<typeof chordSchema>;
export type TimeSignature = z.infer<typeof timeSignatureSchema>;

export function ticksPerMeasure({ beats, unit }: TimeSignature): number {
  return (beats * TICKS_PER_QUARTER * 4) / unit;
}
