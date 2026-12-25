// Backup files on Android: the share sheet and the system's file picker.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Opens the share sheet. Android doesn't tell whether the file was really kept. */
export async function sendFile(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Keep your ChordFlow backup' });
}

/** Lets the user choose a file and reads it. Gives null when nothing was chosen. */
export async function pickFile(): Promise<string | null> {
  // Every file type is allowed, because mail and cloud apps often don't label JSON files correctly.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  return picked.canceled ? null : picked.result.text();
}
