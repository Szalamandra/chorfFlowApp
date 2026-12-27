// The browser preview prints with the browser's own print window, which can also save a PDF.
import { type PdfRequest, pdfHtml } from './template';

/** A browser can only save the file, and its print window already does that. */
export const canShare = false;

export async function printPdf(request: PdfRequest): Promise<void> {
  document.querySelector('iframe#print')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print';
  frame.style.cssText = 'position: fixed; width: 0; height: 0; border: 0; visibility: hidden';
  frame.srcdoc = pdfHtml(request);
  await new Promise((done) => {
    frame.addEventListener('load', done);
    document.body.append(frame);
  });
  frame.contentWindow?.print();
}

export async function sharePdf(): Promise<void> {
  throw new Error('Sharing works in the Android app.');
}
