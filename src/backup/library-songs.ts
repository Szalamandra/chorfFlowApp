// The songs that come with the app. See "Your own songs" in PLAN.md.
import { checkBackup, type Backup } from './format';

/** The songs built into the app, or null in a build without them. */
export function loadOwnSongs(): Backup | null {
  // library/chordflow-my-library.json, or an empty object without that file: see metro.config.js.
  // Read only when it is needed, because it is large.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const file: unknown = require('own-songs');
  const read = checkBackup(file);
  return read.status === 'ok' && read.backup.songs.length > 0 ? read.backup : null;
}

/** Leaves out every song that the library already has, also when it was changed there. Null when nothing is left to add. */
export function missingSongs(own: Backup | null, library: readonly { id: string }[]): Backup | null {
  const known = new Set(library.map(({ id }) => id));
  const songs = own?.songs.filter(({ song }) => !known.has(song.id)) ?? [];
  return own && songs.length > 0 ? { ...own, songs } : null;
}
