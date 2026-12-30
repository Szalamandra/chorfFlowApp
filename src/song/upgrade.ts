import { messageOf } from '@/problem';

import { SCHEMA_VERSION, songSchema, type SongDoc } from './schema';

export type ReadResult =
  | { status: 'ok'; song: SongDoc }
  /** Saved by a newer version of the app. */
  | { status: 'newer'; version: number }
  | { status: 'invalid'; problem: string };

type Upgrade = (song: Record<string, unknown>) => Record<string, unknown>;

/** The entry for version N turns a version N song into version N + 1. */
const UPGRADES: Record<number, Upgrade> = {
  // Version 2 allows marks between the notes of a tab. Older songs have none.
  1: (song) => song,
  // Version 3 allows chord charts. Older songs have none.
  2: (song) => song,
  // Version 4 allows piano notes that are held over a bar line. Older songs have none.
  3: (song) => song,
};

/** Brings a stored song up to a version, without checking the result. */
export function upgradeSong(
  data: Record<string, unknown>,
  upgrades: Record<number, Upgrade> = UPGRADES,
  target: number = SCHEMA_VERSION,
): Record<string, unknown> {
  let song = data;
  for (let version = Number(song.schemaVersion); version < target; version++) {
    const upgrade = upgrades[version];
    if (!upgrade) throw new Error(`There is no upgrade from song version ${version}.`);
    song = { ...upgrade(song), schemaVersion: version + 1 };
  }
  return song;
}

/** Reads a song from storage or a backup. It never throws and never changes the input. */
export function readSong(data: unknown): ReadResult {
  if (typeof data !== 'object' || data === null) return { status: 'invalid', problem: 'This is not a song.' };
  const version = (data as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    return { status: 'invalid', problem: 'The song version is missing.' };
  if (version > SCHEMA_VERSION) return { status: 'newer', version };

  try {
    const result = songSchema.safeParse(upgradeSong(data as Record<string, unknown>));
    if (result.success) return { status: 'ok', song: result.data };
    const issue = result.error.issues[0];
    return { status: 'invalid', problem: `${issue?.path.join('.') || 'song'}: ${issue?.message}` };
  } catch (error) {
    return { status: 'invalid', problem: messageOf(error) };
  }
}
