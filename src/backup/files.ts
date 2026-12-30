// Files on Android: the share sheet and the system's file picker.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Opens the share sheet. Android doesn't tell whether the file was really kept. */
export async function sendFile(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Keep your ChordFlow backup' });
}

export type PickedFile = {
  /** Empty when Android doesn't tell it. */
  name: string;
  size: number;
  text: () => Promise<string>;
  bytes: () => Promise<Uint8Array>;
};

/** Android gives an address such as ".../document/primary%3ADownload%2FSonata.mid", or one with only a number. */
function nameIn(address: string): string {
  let name = address;
  try {
    name = decodeURIComponent(address);
  } catch {
    // Then it is taken as it is.
  }
  name = name.split(/[/:]/).at(-1) ?? '';
  return /\.[a-z0-9]+$/i.test(name) ? name : '';
}

/** Lets the user choose a file. Gives null when nothing was chosen. */
export async function pickFile(): Promise<PickedFile | null> {
  // Every file type is allowed, because mail and cloud apps often don't label files correctly.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled) return null;
  const file = picked.result;
  return { name: nameIn(file.uri), size: file.size ?? 0, text: () => file.text(), bytes: () => file.bytes() };
}
