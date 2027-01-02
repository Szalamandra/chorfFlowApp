import { z } from 'zod';

import { MAX_SECONDS, MIN_SECONDS } from '@/practice/length';

/** The page of a PDF, and where its diagrams stand. */
const pdfSchema = z.object({
  paper: z.enum(['a4', 'letter']).catch('a4'),
  sideways: z.boolean().catch(false),
  columns: z.union([z.literal(1), z.literal(2)]).catch(1),
  /** In points, as in a word processor. */
  fontSize: z.number().min(8).max(24).catch(12),
  diagramsAt: z.enum(['top', 'last']).catch('top'),
});

const songbookSchema = z.object({
  title: z.string().max(200).catch(''),
  order: z.enum(['az', 'chosen']).catch('az'),
  /** The IDs of the songs, in the order they were chosen. */
  songs: z.array(z.string()).catch([]),
});

const metronomeSchema = z
  .object({
    sound: z.boolean().catch(true),
    light: z.boolean().catch(true),
    /** The speed of the metronome's own page. Songs have theirs in their details. */
    bpm: z.number().min(20).max(400).catch(100),
    timeSignature: z.enum(['2/4', '3/4', '4/4', '6/8']).catch('4/4'),
  })
  // Without both, there would be nothing left of it.
  .transform((metronome) => (metronome.sound || metronome.light ? metronome : { ...metronome, sound: true }));

// Each setting falls back to its default on its own, so one damaged value can't reset the others.
export const appPrefsSchema = z.object({
  chordNaming: z.enum(['english', 'hungarian']).catch('english'),
  theme: z.enum(['dark', 'light', 'system']).catch('dark'),
  /** Seconds before playing starts in practice mode. 0 means no countdown. */
  countdown: z.union([z.literal(0), z.literal(3), z.literal(5), z.literal(10)]).catch(0),
  pdf: pdfSchema.catch(pdfSchema.parse({})),
  songbook: songbookSchema.catch(songbookSchema.parse({})),
  /** When a backup was last handed to the share sheet. */
  lastExportAt: z.iso.datetime().nullable().catch(null),
  /** What lights up in practice mode, besides the line at the reading guide. */
  lights: z.enum(['lines', 'bars', 'chords']).catch('bars'),
  /** Whether practice goes back for repeats, for songs without a choice of their own. */
  repeats: z.boolean().catch(true),
  metronome: metronomeSchema.catch(metronomeSchema.parse({})),
});

/** The parts of a song that can be shown or hidden. */
const layersSchema = z.object({
  details: z.boolean().catch(true),
  labels: z.boolean().catch(true),
  lyrics: z.boolean().catch(true),
  chords: z.boolean().catch(true),
  tabs: z.boolean().catch(true),
  piano: z.boolean().catch(true),
  diagrams: z.boolean().catch(false),
});

/** What came out of tapping along with a song. See "Practice: tapping along" in PLAN.md. */
const timingSchema = z
  .object({
    taps: z.array(z.object({ at: z.number().min(0), line: z.string().optional(), chord: z.string().optional() })),
    end: z.number(),
    skipped: z.array(z.string()).catch([]),
    recorded: z.literal(true).optional().catch(undefined),
  })
  .refine(({ taps, end }) => taps.some(({ line }) => line !== undefined) && [...taps.map(({ at }) => at), end].every((at, i, all) => at >= (all[i - 1] ?? 0)));

/** The lowest note chosen for a chord. See "Inversions" in PLAN.md. */
const inversionSchema = z.object({
  /** In half tones above the root. */
  lowest: z.number().int().min(0).max(11),
  /** The guitar shape, from the lowest string to the highest. */
  frets: z.array(z.number().int().min(0).max(24).nullable()).length(6).optional().catch(undefined),
});
/** By the names from `chordKey`. A damaged choice is left out on its own. */
const choicesSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((all) =>
    Object.fromEntries(
      Object.entries(all).flatMap(([key, value]) => {
        const read = inversionSchema.safeParse(value);
        return read.success ? [[key, read.data]] : [];
      }),
    ),
  );

const inversionsSchema = z.object({
  guitar: choicesSchema,
  piano: choicesSchema,
  /** Adds the lowest note to the names of the chords, as in C/E. */
  inNames: z.boolean().catch(false),
  /** Puts the piano chords of the song close together. */
  close: z.boolean().catch(false),
});

/** How a song shows its piano notes. See "Piano notes: as sheet music" in PLAN.md. */
const notationSchema = z.object({
  /** As sheet music. Otherwise they are blocks. */
  sheet: z.boolean().catch(false),
  /** Writes the names of the notes beside them, on sheet music. */
  names: z.boolean().catch(false),
});

const practiceSchema = z.object({
  fontSize: z.number().min(12).max(60).catch(26),
  /** How long the song takes to scroll through, or null while the app estimates it. */
  seconds: z.number().int().min(MIN_SECONDS).max(MAX_SECONDS).nullable().catch(null),
  timing: timingSchema.nullable().catch(null),
  /** The tapped times are used. Otherwise the song scrolls evenly, and keeps them. */
  follow: z.boolean().catch(true),
  /** How much longer the song takes than it was tapped. Above 1 is slower. */
  pace: z.number().min(0.01).max(100).catch(1),
  /** Whether the text goes back for repeats, or null for the choice in the settings. */
  repeats: z.boolean().nullable().catch(null),
  /** Whether the recording plays with the text, for a song that has one. */
  sound: z.boolean().catch(true),
  /** Whether the metronome runs with the text. */
  click: z.boolean().catch(false),
});

export const songViewPrefsSchema = z.object({
  transpose: z.number().int().min(-11).max(11).catch(0),
  fontSize: z.number().min(12).max(60).catch(20),
  instrument: z.enum(['guitar', 'piano']).catch('guitar'),
  layers: layersSchema.catch(layersSchema.parse({})),
  inversions: inversionsSchema.catch(inversionsSchema.parse({})),
  notation: notationSchema.catch(notationSchema.parse({})),
  practice: practiceSchema.catch(practiceSchema.parse({})),
});

export type AppPrefs = z.infer<typeof appPrefsSchema>;
export type PdfPrefs = AppPrefs['pdf'];
export type SongbookPrefs = AppPrefs['songbook'];
export type SongViewPrefs = z.infer<typeof songViewPrefsSchema>;
export type Layers = SongViewPrefs['layers'];
export type Inversion = z.infer<typeof inversionSchema>;
export type Inversions = SongViewPrefs['inversions'];
export type Notation = SongViewPrefs['notation'];
export type PracticePrefs = SongViewPrefs['practice'];
export type Instrument = SongViewPrefs['instrument'];

export const DEFAULT_PREFS: AppPrefs = appPrefsSchema.parse({});
export const DEFAULT_VIEW: SongViewPrefs = songViewPrefsSchema.parse({});
