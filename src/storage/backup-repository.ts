import { randomUUID } from 'expo-crypto';

import { readBackup, writeBackup, type Backup } from '@/backup/format';
import { planRestore, type LibrarySong, type RestoreMode, type RestorePlan } from '@/backup/plan-restore';
import { songViewPrefsSchema } from '@/settings/prefs';

import type { Database, SqlConnection } from './database';
import { readAppPrefs, readPrefs, writeAppPrefs, writeSongView } from './prefs-repository';
import { markDeleted, parseStored, writeSong } from './song-repository';

const KEPT_SNAPSHOTS = 3;

type LibraryRow = LibrarySong & { title: string };
type Snapshot = { id: number; createdAt: string; backup: string };

async function readLibrary(sql: SqlConnection): Promise<LibraryRow[]> {
  const rows = await sql.all<{ id: string; title: string; doc: string; updatedAt: string; deletedAt: string | null; prefs: string | null }>(
    `SELECT songs.id, title, doc, updated_at AS updatedAt, deleted_at AS deletedAt, prefs
     FROM songs LEFT JOIN song_view_prefs ON song_id = songs.id ORDER BY updated_at, songs.id`,
  );
  return rows.map(({ id, title, doc, updatedAt, deletedAt, prefs }) => {
    const stored = parseStored(doc);
    const song = stored.status === 'ok' ? stored.song : null;
    return { id, title, updatedAt, deleted: deletedAt !== null, song, view: readPrefs(songViewPrefsSchema, prefs) };
  });
}

async function makeBackup(sql: SqlConnection, library: LibraryRow[], createdAt: string): Promise<Backup> {
  const { chordNaming, theme } = await readAppPrefs(sql);
  const songs = library.flatMap(({ song, updatedAt, view, deleted }) => (song && !deleted ? [{ updatedAt, view, song }] : []));
  return { createdAt, settings: { chordNaming, theme }, songs };
}

async function applyPlan(sql: SqlConnection, plan: RestorePlan, at: string): Promise<void> {
  for (const { reason, song, updatedAt, view } of plan.write) {
    if (reason === 'kept') await sql.run('UPDATE songs SET updated_at = ? WHERE id = ?', [updatedAt, song.id]);
    else await writeSong(sql, song, updatedAt);
    await writeSongView(sql, song.id, view);
  }
  for (const id of plan.remove) await markDeleted(sql, id, at);
  if (plan.settings) await writeAppPrefs(sql, plan.settings);
}

async function addSnapshot(sql: SqlConnection, backup: Backup): Promise<void> {
  await sql.run('INSERT INTO restore_snapshots (created_at, backup) VALUES (?, ?)', [backup.createdAt, writeBackup(backup)]);
  await sql.run('DELETE FROM restore_snapshots WHERE id NOT IN (SELECT id FROM restore_snapshots ORDER BY id DESC LIMIT ?)', [
    KEPT_SNAPSHOTS,
  ]);
}

const newestSnapshot = async (sql: SqlConnection): Promise<Snapshot | undefined> =>
  (await sql.all<Snapshot>('SELECT id, created_at AS createdAt, backup FROM restore_snapshots ORDER BY id DESC LIMIT 1'))[0];

export function createBackupRepository(database: Database, now: () => Date = () => new Date(), newId: () => string = randomUUID) {
  return {
    /** The whole library as a backup file, with the titles of the songs that had to be left out. */
    create: (): Promise<{ text: string; createdAt: string; songs: number; unreadable: string[] }> =>
      database.transaction(async (sql) => {
        const library = await readLibrary(sql);
        const backup = await makeBackup(sql, library, now().toISOString());
        return {
          text: writeBackup(backup),
          createdAt: backup.createdAt,
          songs: backup.songs.length,
          unreadable: library.filter(({ song, deleted }) => !song && !deleted).map(({ title }) => title),
        };
      }),

    /** What a restore would do right now. */
    preview: (backup: Backup, mode: RestoreMode): Promise<RestorePlan> =>
      database.transaction(async (sql) => planRestore(await readLibrary(sql), backup, mode, newId)),

    /** Copies the library, then restores. Either all of it happens or none. */
    restore: (backup: Backup, mode: RestoreMode): Promise<RestorePlan> =>
      database.transaction(async (sql) => {
        const at = now().toISOString();
        const library = await readLibrary(sql);
        await addSnapshot(sql, await makeBackup(sql, library, at));
        const plan = planRestore(library, backup, mode, newId);
        await applyPlan(sql, plan, at);
        if (mode === 'replace') {
          const { lastExportAt } = await readAppPrefs(sql);
          if (!lastExportAt || lastExportAt < backup.createdAt) await writeAppPrefs(sql, { lastExportAt: backup.createdAt });
        }
        return plan;
      }),

    /** The copy that "Undo last restore" would put back. */
    lastSnapshot: (): Promise<{ createdAt: string; songs: number } | null> =>
      database.transaction(async (sql) => {
        const snapshot = await newestSnapshot(sql);
        const read = snapshot && readBackup(snapshot.backup);
        return snapshot && read?.status === 'ok' ? { createdAt: snapshot.createdAt, songs: read.backup.songs.length } : null;
      }),

    undoRestore: (): Promise<void> =>
      database.transaction(async (sql) => {
        const snapshot = await newestSnapshot(sql);
        const read = snapshot && readBackup(snapshot.backup);
        if (!snapshot || read?.status !== 'ok') throw new Error('There is no restore to undo.');
        const at = now().toISOString();
        const library = await readLibrary(sql);
        const before = await makeBackup(sql, library, at);
        await applyPlan(sql, planRestore(library, read.backup, 'replace', newId), at);
        await sql.run('DELETE FROM restore_snapshots WHERE id = ?', [snapshot.id]);
        await addSnapshot(sql, before);
      }),

    /** The date of the last export, and whether songs have changed since. */
    exportState: (): Promise<{ lastExportAt: string | null; changed: boolean }> =>
      database.transaction(async (sql) => {
        const { lastExportAt } = await readAppPrefs(sql);
        const [row] = await sql.all<{ changed: number }>(
          'SELECT COUNT(*) AS changed FROM songs WHERE deleted_at IS NULL AND updated_at > ?',
          [lastExportAt ?? ''],
        );
        return { lastExportAt, changed: (row?.changed ?? 0) > 0 };
      }),
  };
}
