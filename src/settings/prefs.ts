import { z } from 'zod';

import { MAX_SECONDS, MIN_SECONDS } from '@/practice/length';

// Each setting falls back to its default on its own, so one damaged value can't reset the others.
export const appPrefsSchema = z.object({
  chordNaming: z.enum(['english', 'hungarian']).catch('english'),
  theme: z.enum(['dark', 'light', 'system']).catch('dark'),
  /** Seconds before playing starts in practice mode. 0 means no countdown. */
  countdown: z.union([z.literal(0), z.literal(3), z.literal(5), z.literal(10)]).catch(0),
  /** When a backup was last handed to the share sheet. */
  lastExportAt: z.iso.datetime().nullable().catch(null),
});

/** The parts of a song that can be shown or hidden. */
const layersSchema = z.object({
  details: z.boolean().catch(true),
  labels: z.boolean().catch(true),
  lyrics: z.boolean().catch(true),
  chords: z.boolean().catch(true),
  diagrams: z.boolean().catch(false),
});

const practiceSchema = z.object({
  fontSize: z.number().min(12).max(60).catch(26),
  /** How long the song takes to scroll through, or null while the app estimates it. */
  seconds: z.number().int().min(MIN_SECONDS).max(MAX_SECONDS).nullable().catch(null),
});

export const songViewPrefsSchema = z.object({
  transpose: z.number().int().min(-11).max(11).catch(0),
  fontSize: z.number().min(12).max(60).catch(20),
  instrument: z.enum(['guitar', 'piano']).catch('guitar'),
  layers: layersSchema.catch(layersSchema.parse({})),
  practice: practiceSchema.catch(practiceSchema.parse({})),
});

export type AppPrefs = z.infer<typeof appPrefsSchema>;
export type SongViewPrefs = z.infer<typeof songViewPrefsSchema>;
export type Layers = SongViewPrefs['layers'];
export type Instrument = SongViewPrefs['instrument'];

export const DEFAULT_VIEW: SongViewPrefs = songViewPrefsSchema.parse({});
