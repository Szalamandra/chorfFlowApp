// Works out what a restore changes, without changing anything. See "Restore" in PLAN.md.
import type { SongViewPrefs } from '@/settings/prefs';
import type { SongDoc } from '@/song/schema';

import type { Backup, BackupSettings, BackupSong } from './format';

export type RestoreMode = 'merge' | 'replace';
export type LibrarySong = {
  id: string;
  updatedAt: string;
  view: SongViewPrefs;
  deleted: boolean;
  /** Null when the app can't read the stored song. */
  song: SongDoc | null;
};
export type RestoreWrite = BackupSong & { reason: 'added' | 'copy' | 'replaced' | 'kept' };
export type RestorePlan = {
  write: RestoreWrite[];
  /** Merge only: songs that are already in the library. */
  skipped: number;
  /** Replace only: IDs of the songs to delete. */
  remove: string[];
  /** Null keeps the app's own settings. */
  settings: BackupSettings | null;
};

/** The same text for equal songs, whatever the order of their fields. */
function fingerprint(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(fingerprint).join()}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'null';
  const fields = Object.entries(value).filter(([, field]) => field !== undefined);
  return `{${fields.sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, field]) => `${name}:${fingerprint(field)}`).join()}}`;
}

const withoutId = (song: SongDoc) => fingerprint({ ...song, id: '' });

export function planRestore(library: readonly LibrarySong[], backup: Backup, mode: RestoreMode, newId: () => string): RestorePlan {
  const stored = new Map(library.map((entry) => [entry.id, entry]));
  const plan: RestorePlan = { write: [], skipped: 0, remove: [], settings: mode === 'replace' ? backup.settings : null };
  const keep = new Set<string>();

  /** The song's ID is taken by a different song, so it gets a new one. */
  const addCopy = (entry: BackupSong) => {
    const copy = { ...entry.song, meta: { ...entry.song.meta, title: `${entry.song.meta.title} (from backup)` } };
    const same = library.find((other) => other.song && !other.deleted && withoutId(other.song) === withoutId(copy));
    if (same) {
      keep.add(same.id);
      plan.skipped++;
    } else plan.write.push({ ...entry, song: { ...copy, id: newId() }, reason: 'copy' });
  };

  for (const entry of backup.songs) {
    const own = stored.get(entry.song.id);
    keep.add(entry.song.id);
    if (!own) plan.write.push({ ...entry, reason: 'added' });
    else if (!own.song) addCopy(entry);
    else if (own.deleted) plan.write.push({ ...entry, reason: 'added' });
    else if (fingerprint(own.song) === fingerprint(entry.song)) {
      if (mode === 'replace') plan.write.push({ ...entry, reason: 'kept' });
      else plan.skipped++;
    } else if (mode === 'replace') plan.write.push({ ...entry, reason: 'replaced' });
    else addCopy(entry);
  }
  if (mode === 'replace')
    plan.remove = library.filter((entry) => entry.song && !entry.deleted && !keep.has(entry.id)).map((entry) => entry.id);
  return plan;
}
