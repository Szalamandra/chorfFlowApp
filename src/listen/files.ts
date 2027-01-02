// The recordings of the songs and the file for the words, in the app's own storage on the phone.
// See "Recordings: keeping and playing them" in PLAN.md.
import { Directory, File, Paths } from 'expo-file-system';

import { sumOf, WORD_FILE_NAME, WORD_FILE_SIZE, WORD_FILE_START, WORD_FILE_SUM } from './word-model';

/** What the microphone writes to. */
const LISTENING = 'listening.m4a';

export type SoundFile = { uri: string; size: number };

const folder = (name: string) => {
  const directory = new Directory(Paths.document, name);
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
};
const recordings = () => folder('recordings');
const wordFile = () => new File(folder('listen'), WORD_FILE_NAME);
const describe = (file: File): SoundFile => ({ uri: file.uri, size: file.size ?? 0 });

/** Lets the user choose a file. Gives null when nothing was chosen. */
export async function chooseFile(): Promise<SoundFile | null> {
  // Every file type is allowed, because mail and cloud apps often don't label files correctly.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  return picked.canceled ? null : describe(picked.result);
}

/** Where the microphone writes to, until the recording belongs to a song. */
export function newRecording(): string {
  dropNewRecording();
  return new File(Paths.cache, LISTENING).uri;
}

/** Forgets what the microphone wrote, once it isn't needed any more. */
export function dropNewRecording(): void {
  const file = new File(Paths.cache, LISTENING);
  if (file.exists) file.delete();
}

const recordingOf = (song: string): File | undefined => recordings().list().find((entry): entry is File => entry instanceof File && entry.name === song);

export const findRecording = async (song: string): Promise<SoundFile | null> => {
  const file = recordingOf(song);
  return file ? describe(file) : null;
};

/** Copies a recording into the app. The old one of the song is only given up when the new one is complete. */
export async function keepRecording(song: string, from: string): Promise<SoundFile> {
  const target = new File(recordings(), song);
  if (target.uri === from) return describe(target);
  const part = new File(recordings(), `${song}.part`);
  await new File(from).copy(part, { overwrite: true });
  await part.move(target, { overwrite: true });
  return describe(new File(recordings(), song));
}

export const deleteRecording = async (song: string): Promise<void> => recordingOf(song)?.delete();

export async function findWordFile(): Promise<string | null> {
  const file = wordFile();
  return file.exists && file.size === WORD_FILE_SIZE ? file.uri : null;
}

/** Copies the file for the words into the app. Gives false when it is another file. */
export async function openWordFile({ uri, size }: SoundFile): Promise<boolean> {
  if (size !== WORD_FILE_SIZE) return false;
  const file = new File(uri);
  const handle = file.open();
  try {
    if (sumOf(await handle.readBytes(WORD_FILE_START)) !== WORD_FILE_SUM) return false;
  } finally {
    handle.close();
  }
  if (Paths.availableDiskSpace < size * 1.2) throw new Error('There isn’t enough free space on the phone.');
  await file.copy(wordFile(), { overwrite: true });
  return true;
}

export async function deleteWordFile(): Promise<void> {
  const file = wordFile();
  if (file.exists) file.delete();
}
