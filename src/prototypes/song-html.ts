// Phase 0 prototype. The real print templates are written in Phase 6.
import type { SampleSection } from './sample-song';
import { wrapLine } from './wrap-line';

export type PageSetup = { size: 'A4' | 'Letter'; landscape: boolean };

/** Page sizes in CSS points (72 per inch), the unit expo-print uses. */
const PAGE_SIZES = { A4: [595, 842], Letter: [612, 792] } as const;

export function pageDimensions({ size, landscape }: PageSetup): { width: number; height: number } {
  const [short, long] = PAGE_SIZES[size];
  return landscape ? { width: long, height: short } : { width: short, height: long };
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

export function songHtml(options: {
  title: string;
  sections: SampleSection[];
  fontBase64: string;
  page: PageSetup;
}): string {
  const { width, height } = pageDimensions(options.page);

  const body = options.sections
    .map((section) => {
      const lines = section.lines.map((line) => {
        const words = wrapLine(line.text, line.chords).map((word) => {
          const segments = word.map(
            (s) => `<span class="segment"><b>${escapeHtml(s.chord ?? '')}&nbsp;</b><i>${escapeHtml(s.text)}&#8203;</i></span>`,
          );
          return `<span class="word">${segments.join('')}</span>`;
        });
        return `<div class="line">${words.join('')}</div>`;
      });
      return `<section><h2>${escapeHtml(section.label)}</h2>${lines.join('')}</section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'SongFont';
    src: url(data:font/ttf;base64,${options.fontBase64}) format('truetype');
  }
  @page {
    size: ${width}pt ${height}pt;
    margin: 48pt 42pt;
    @bottom-center { content: counter(page) ' / ' counter(pages); font: 10pt sans-serif; }
  }
  body { font-family: 'SongFont', monospace; font-size: 13pt; margin: 0; color: #000; }
  h1 { font-size: 20pt; margin: 0 0 12pt; }
  h2 { font-size: 10pt; margin: 14pt 0 4pt; break-after: avoid; }
  .line { display: flex; flex-wrap: wrap; align-items: flex-end; break-inside: avoid; margin-bottom: 4pt; }
  .word { display: inline-flex; }
  .segment { display: inline-flex; flex-direction: column; }
  .segment b { font-size: 10.5pt; line-height: 1.2; }
  .segment i { font-style: normal; line-height: 1.35; white-space: pre; }
</style>
</head>
<body>
<h1>${escapeHtml(options.title)}</h1>
${body}
</body>
</html>`;
}
