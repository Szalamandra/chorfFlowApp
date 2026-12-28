// The backup file. See "Backup file" in PLAN.md.
import { z } from 'zod';

import { appPrefsSchema, songViewPrefsSchema, type AppPrefs, type SongViewPrefs } from '@/settings/prefs';
import type { SongDoc } from '@/song/schema';
import { readSong } from '@/song/upgrade';

const FORMAT = 'chordflow-backup';
const VERSION = 1;

/** Every app setting, except the date of the last export. */
export type BackupSettings = Omit<AppPrefs, 'lastExportAt'>;
export type BackupSong = { updatedAt: string; view: SongViewPrefs; song: SongDoc };
export type Backup = { createdAt: string; settings: BackupSettings; songs: BackupSong[] };
export type DamagedSong = { title: string; problem: string };
type ReadBackupResult =
  | { status: 'ok'; backup: Backup; damaged: DamagedSong[] }
  /** Made by a newer version of the app. */
  | { status: 'newer' }
  | { status: 'invalid'; problem: string };

const date = z.iso.datetime();
const settingsSchema = appPrefsSchema.omit({ lastExportAt: true });
const fileSchema = z.object({ createdAt: date, songs: z.array(z.unknown()) });

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Also drops whatever isn't a setting for the backup. */
export const backupSettings = (prefs: AppPrefs): BackupSettings => settingsSchema.parse(prefs);

export function writeBackup({ createdAt, settings, songs }: Backup): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, createdAt, settings, songs }, null, 1);
}

/** Checks the whole file. Nothing is restored from here, so a bad file can't do any harm. */
export function readBackup(text: string): ReadBackupResult {
  let content: unknown;
  try {
    content = JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch {
    return { status: 'invalid', problem: 'The file is damaged or incomplete, or it is not a backup.' };
  }
  return checkBackup(content);
}

export function checkBackup(content: unknown): ReadBackupResult {
  const data = asObject(content);
  if (data.format !== FORMAT) return { status: 'invalid', problem: 'This is not a ChordFlow backup.' };
  if (typeof data.version === 'number' && data.version > VERSION) return { status: 'newer' };
  const file = fileSchema.safeParse(data);
  if (data.version !== VERSION || !file.success) return { status: 'invalid', problem: 'The backup is damaged.' };

  const { createdAt } = file.data;
  const songs: BackupSong[] = [];
  const damaged: DamagedSong[] = [];
  const seen = new Set<string>();
  for (const [index, value] of file.data.songs.entries()) {
    const entry = asObject(value);
    const result = readSong(entry.song);
    if (result.status === 'newer') return { status: 'newer' };
    if (result.status === 'ok' && !seen.has(result.song.id)) {
      seen.add(result.song.id);
      songs.push({
        updatedAt: date.catch(createdAt).parse(entry.updatedAt),
        view: songViewPrefsSchema.parse(asObject(entry.view)),
        song: result.song,
      });
      continue;
    }
    const title = asObject(asObject(entry.song).meta).title;
    damaged.push({
      title: typeof title === 'string' && title.trim() ? title.trim() : `Song ${index + 1} in the file`,
      problem: result.status === 'ok' ? 'The file has another song with the same ID.' : result.problem,
    });
  }
  return { status: 'ok', backup: { createdAt, settings: settingsSchema.parse(asObject(data.settings)), songs }, damaged };
}
