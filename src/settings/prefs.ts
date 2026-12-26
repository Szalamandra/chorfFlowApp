import { z } from 'zod';

// Each setting falls back to its default on its own, so one damaged value can't reset the others.
export const appPrefsSchema = z.object({
  chordNaming: z.enum(['english', 'hungarian']).catch('english'),
  theme: z.enum(['dark', 'light', 'system']).catch('dark'),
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

export const songViewPrefsSchema = z.object({
  transpose: z.number().int().min(-11).max(11).catch(0),
  fontSize: z.number().min(12).max(60).catch(20),
  instrument: z.enum(['guitar', 'piano']).catch('guitar'),
  layers: layersSchema.catch(layersSchema.parse({})),
});

export type AppPrefs = z.infer<typeof appPrefsSchema>;
export type SongViewPrefs = z.infer<typeof songViewPrefsSchema>;
export type Layers = SongViewPrefs['layers'];
export type Instrument = SongViewPrefs['instrument'];

export const DEFAULT_VIEW: SongViewPrefs = songViewPrefsSchema.parse({});
