import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';

import { Database } from './database';
import { migrate } from './migrations';
import { createPrefsRepository } from './prefs-repository';
import { createSongRepository } from './song-repository';

async function open() {
  const sqlite = await openDatabaseAsync('chordflow.db');
  if (Platform.OS !== 'web') await sqlite.execAsync('PRAGMA journal_mode = WAL');
  await sqlite.execAsync('PRAGMA foreign_keys = ON');

  const database = new Database({
    exec: (sql) => sqlite.execAsync(sql),
    run: async (sql, values = []) => void (await sqlite.runAsync(sql, values)),
    all: (sql, values = []) => sqlite.getAllAsync(sql, values),
  });
  await migrate(database);
  return { songs: createSongRepository(database), prefs: createPrefsRepository(database) };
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
