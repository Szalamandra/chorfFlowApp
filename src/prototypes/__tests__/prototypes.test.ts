import { parseMarked, sampleSections } from '../sample-song';
import { pageDimensions, songHtml } from '../song-html';
import { splitGraphemes, wrapLine, type PlacedChord } from '../wrap-line';

function readBack(text: string, chords: readonly PlacedChord[]) {
  const segments = wrapLine(text, chords).flat();
  const found: PlacedChord[] = [];
  let at = 0;
  for (const segment of segments) {
    if (segment.chord) found.push({ at, name: segment.chord });
    at += splitGraphemes(segment.text).length;
  }
  return { text: segments.map((s) => s.text).join('').replace(/\u00A0/g, ' '), chords: found };
}

describe('wrapLine', () => {
  const lines = sampleSections.flatMap((s) => s.lines.map((line, i) => [`${s.label} ${i + 1}`, line] as const));

  test.each([
    ...lines,
    ['empty line', { text: '', chords: [] }] as const,
    ['chord-only line', parseMarked('[Am][F][C]')] as const,
    ['chords at both ends', parseMarked('[C]ő[G]')] as const,
    ['leading and double spaces', parseMarked('  [C]a  [G]b ')] as const,
  ])('keeps the text and every chord position: %s', (_name, line) => {
    expect(readBack(line.text, line.chords)).toEqual(line);
  });

  test('counts a letter typed with a separate accent as one character', () => {
    expect(readBack('o\u030Bszi', [{ at: 1, name: 'G' }])).toEqual({ text: 'őszi', chords: [{ at: 1, name: 'G' }] });
  });
});

describe('songHtml', () => {
  const html = songHtml({
    title: '<b>"A" & \'B\'</b>',
    sections: [{ label: '<Verse>', lines: [{ text: '<script>x</script>', chords: [] }] }],
    fontBase64: '',
    page: { size: 'A4', landscape: true },
  });

  test('escapes song text', () => {
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>"A"');
    expect(html).toContain('&lt;Verse&gt;');
  });

  test('swaps the page size for landscape', () => {
    expect(pageDimensions({ size: 'A4', landscape: true })).toEqual({ width: 842, height: 595 });
    expect(html).toContain('size: 842pt 595pt');
  });
});
