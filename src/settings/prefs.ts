import { z } from 'zod';

// Each setting falls back to its default on its own, so one damaged value can't reset the others.
export const appPrefsSchema = z.object({
  chordNaming: z.enum(['english', 'hungarian']).catch('english'),
  theme: z.enum(['dark', 'light', 'system']).catch('dark'),
  /** When a backup was last handed to the share sheet. */
  lastExportAt: z.iso.datetime().nullable().catch(null),
});

export const songViewPrefsSchema = z.object({
  transpose: z.number().int().min(-11).max(11).catch(0),
  fontSize: z.number().min(12).max(60).catch(20),
});

export type AppPrefs = z.infer<typeof appPrefsSchema>;
export type SongViewPrefs = z.infer<typeof songViewPrefsSchema>;

export const DEFAULT_VIEW: SongViewPrefs = songViewPrefsSchema.parse({});
