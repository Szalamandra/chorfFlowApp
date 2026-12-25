import type { Database } from './database';

/** Each entry moves the database up one version. Never change an entry that has been released: add a new one. */
export const MIGRATIONS = [
  `
  CREATE TABLE songs (
    id TEXT PRIMARY KEY NOT NULL,
    doc TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    artist TEXT,
    kind TEXT NOT NULL,
    song_key TEXT,
    bpm REAL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE song_view_prefs (
    song_id TEXT PRIMARY KEY NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
    prefs TEXT NOT NULL
  );
  CREATE TABLE app_prefs (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    prefs TEXT NOT NULL
  );
  `,
  // Copies of the library, made just before a restore.
  `
  CREATE TABLE restore_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    backup TEXT NOT NULL
  );
  `,
];

export async function migrate(database: Database, migrations: readonly string[] = MIGRATIONS): Promise<void> {
  await database.transaction(async (sql) => {
    const [row] = await sql.all<{ user_version: number }>('PRAGMA user_version');
    const version = row?.user_version ?? 0;
    if (version > migrations.length) throw new Error('The songs were saved by a newer version of ChordFlow. Please update the app.');
    for (const migration of migrations.slice(version)) await sql.exec(migration);
    await sql.exec(`PRAGMA user_version = ${migrations.length}`);
  });
}
