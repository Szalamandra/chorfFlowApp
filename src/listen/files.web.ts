// The recordings of the songs in the browser preview. The browser keeps them in its own file storage.
import type { SoundFile } from './files';
import { sumOf, WORD_FILE_SIZE, WORD_FILE_START, WORD_FILE_SUM } from './word-model';

/** The helper program has its own copy of the file for the words, so the browser only remembers that it was opened. */
const WORDS = 'chordflow-words';

const recordings = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('recordings', { create: true });
const describe = (file: Blob): SoundFile => ({ uri: URL.createObjectURL(file), size: file.size });
const read = async (address: string) => (await fetch(address)).blob();

export function chooseFile(): Promise<SoundFile | null> {
  return new Promise((done) => {
    const field = document.createElement('input');
    field.type = 'file';
    // It has to be on the page, or some browsers never report the chosen file.
    field.style.display = 'none';
    document.body.append(field);
    const end = (file?: File) => {
      field.remove();
      done(file ? describe(file) : null);
    };
    field.addEventListener('cancel', () => end());
    field.addEventListener('change', () => end(field.files?.[0]));
    field.click();
  });
}

/** Here, a new recording is only in the memory of the browser. */
export function dropNewRecording(): void {}

export async function findRecording(song: string): Promise<SoundFile | null> {
  try {
    return describe(await (await (await recordings()).getFileHandle(song)).getFile());
  } catch {
    return null;
  }
}

export async function keepRecording(song: string, from: string): Promise<SoundFile> {
  const sound = await read(from);
  const file = await (await recordings()).getFileHandle(song, { create: true });
  const out = await file.createWritable();
  await out.write(sound);
  await out.close();
  return describe(sound);
}

export async function deleteRecording(song: string): Promise<void> {
  await (await recordings()).removeEntry(song).catch(() => {});
}

export const findWordFile = async (): Promise<string | null> => localStorage.getItem(WORDS);

export async function openWordFile({ uri, size }: SoundFile): Promise<boolean> {
  if (size !== WORD_FILE_SIZE) return false;
  const start = (await read(uri)).slice(0, WORD_FILE_START);
  if (sumOf(new Uint8Array(await start.arrayBuffer())) !== WORD_FILE_SUM) return false;
  localStorage.setItem(WORDS, WORDS);
  return true;
}

export const deleteWordFile = async (): Promise<void> => localStorage.removeItem(WORDS);
