// Makes the PDF on Android, and hands it to the print screen or to another app.
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { pageSize, type PdfRequest, pdfHtml } from './template';

export const canShare = true;

/** Makes the file and gives its address. The print screen and other apps show its name, so it has to be a good one. */
async function makeFile(request: PdfRequest, name: string): Promise<string> {
  const { uri } = await Print.printToFileAsync({ html: pdfHtml(request), ...pageSize(request.page) });
  const made = new File(uri);
  const named = new File(Paths.cache, name);
  if (named.exists) named.delete();
  await made.move(named);
  return named.uri;
}

/** Opens Android's print screen, which shows the pages and can print them or save them as a PDF. */
export async function printPdf(request: PdfRequest, name: string): Promise<void> {
  const uri = await makeFile(request, name);
  const { landscape, portrait } = Print.Orientation;
  await Print.printAsync({ uri, orientation: request.page.sideways ? landscape : portrait });
}

export async function sharePdf(request: PdfRequest, name: string): Promise<void> {
  await Sharing.shareAsync(await makeFile(request, name), { mimeType: 'application/pdf', dialogTitle: name });
}
