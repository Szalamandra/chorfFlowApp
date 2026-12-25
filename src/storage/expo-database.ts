import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';

import { createBackupRepository } from './backup-repository';
import { Database } from './database';
import { migrate } from './migrations';
import { createPrefsRepository } from './prefs-repository';
import { createSongRepository } from './song-repository';

const WEB_ATTEMPTS = 8;

/** After a reload, the browser needs a moment to let go of the old page's database. Android opens it at once. */
async function openFile() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await openDatabaseAsync('chordflow.db');
    } catch (error) {
      if (Platform.OS !== 'web' || attempt === WEB_ATTEMPTS) throw error;
      await new Promise((done) => setTimeout(done, 400));
    }
  }
}

async function open() {
  const sqlite = await openFile();
  if (Platform.OS !== 'web') await sqlite.execAsync('PRAGMA journal_mode = WAL');
  await sqlite.execAsync('PRAGMA foreign_keys = ON');

  const database = new Database({
    exec: (sql) => sqlite.execAsync(sql),
    run: async (sql, values = []) => void (await sqlite.runAsync(sql, values)),
    all: (sql, values = []) => sqlite.getAllAsync(sql, values),
  });
  await migrate(database);
  return { songs: createSongRepository(database), prefs: createPrefsRepository(database), backups: createBackupRepository(database) };
}

export type Storage = Awaited<ReturnType<typeof open>>;

let storage: Promise<Storage> | undefined;

/** Opens the database once and shares it. After a failure, the next call tries again. */
export function getStorage(): Promise<Storage> {
  storage ??= open().catch((error: unknown) => {
    storage = undefined;
    throw error;
  });
  return storage;
}
