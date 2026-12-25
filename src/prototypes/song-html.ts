// Phase 0 prototype. The real print templates are written in Phase 6.
import { formatChord, formatKey, type ChordNaming } from '@/music/chord';
import { layoutLine } from '@/music/layout';
import { createTransposer } from '@/music/transpose';
import type { SongDoc } from '@/song/schema';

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
  song: SongDoc;
  /** In semitones, as chosen in the viewer. */
  transpose: number;
  naming: ChordNaming;
  fontBase64: string;
  page: PageSetup;
}): string {
  const { width, height } = pageDimensions(options.page);
  const { song, naming } = options;
  const shown = createTransposer(song, options.transpose);

  const body = song.sections
    .map((section) => {
      const lines = section.blocks.map((line) => {
        if (line.type !== 'lyric') return '';
        const chords = line.chords.map((mark) => ({ at: mark.at, name: formatChord(shown.chord(mark.chord), naming) }));
        const words = layoutLine(line.text, chords).map((word) => {
          const segments = word.map(
            (s) =>
              `<span class="segment${s.overhang ? ' overhang' : ''}"><b>${escapeHtml(s.chord ?? '')}&nbsp;</b>` +
              `<span class="lyric"><i>${escapeHtml(s.text)}&#8203;</i>${s.joins ? '<u></u>' : ''}</span></span>`,
          );
          return `<span class="word">${segments.join('')}</span>`;
        });
        return `<div class="line${line.text.trim() === '' && chords.length > 0 ? ' chords-only' : ''}">${words.join('')}</div>`;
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
  h1 { font-size: 20pt; margin: 0; }
  p { font-size: 10pt; margin: 2pt 0 12pt; }
  h2 { font-size: 10pt; margin: 14pt 0 4pt; break-after: avoid; }
  .line { display: flex; flex-wrap: wrap; align-items: flex-end; break-inside: avoid; margin-bottom: 4pt; }
  .word { display: inline-flex; }
  .segment { display: inline-flex; flex-direction: column; }
  .segment b { font-size: 10.4pt; line-height: 1.2; white-space: nowrap; }
  .overhang b { width: 0; }
  .lyric { display: flex; align-items: center; }
  .chords-only .lyric { display: none; }
  .lyric u { flex: 1; align-self: stretch; position: relative; overflow: hidden; }
  .lyric u::before { content: ''; position: absolute; top: 50%; left: 1.5pt; right: 1.5pt; height: 0.8pt; background: #777; }
  .segment i { font-style: normal; line-height: 1.35; white-space: pre; }
</style>
</head>
<body>
<h1>${escapeHtml(song.meta.title)}</h1>
<p>${escapeHtml([song.meta.artist, shown.key && `Key: ${formatKey(shown.key, naming)}`].filter(Boolean).join(' · '))}</p>
${body}
</body>
</html>`;
}
