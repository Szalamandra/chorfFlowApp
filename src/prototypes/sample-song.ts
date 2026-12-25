// Phase 0 prototype data. Original text, written for testing accents and long lines.
import type { PlacedChord } from './wrap-line';

export type SampleLine = { text: string; chords: PlacedChord[] };
export type SampleSection = { label: string; lines: SampleLine[] };

/** Marks chords inline, so a test line shows where each chord belongs: "[Am]Hello [F]world". */
export function parseMarked(marked: string): SampleLine {
  const chords: PlacedChord[] = [];
  let text = '';
  for (const part of marked.normalize('NFC').split(/(\[[^\]]+\])/)) {
    if (part.startsWith('[') && part.endsWith(']')) {
      // Sample text has only precomposed letters, so code points and visible characters match.
      chords.push({ at: Array.from(text).length, name: part.slice(1, -1) });
    } else {
      text += part;
    }
  }
  return { text, chords };
}

const section = (label: string, lines: string[]): SampleSection => ({
  label,
  lines: lines.map(parseMarked),
});

export const sampleSections: SampleSection[] = [
  section('Intro', ['[Am][F][C][G/B]']),
  section('Verse 1', [
    '[Am]Őszi fény a há[F]zfalon, árnyék[C]ból szőtt csendes [G]dal,',
    '[Am]minden ajtó résny[F]ire nyílt, s az út[C]on hosszú por sz[G]alad.',
    'Üvegcs[Dm7]engés, téli [F]kert, egy [C]régi hang visszat[G]alál',
  ]),
  section('Chorus', [
    '[F]Fényből [G]fénybe [Em]lépünk [Am]át, s a [F]tűnő [G]éjben [C]zeng tov[C/E]ább',
    '[F]Hosszú[G]hosszú[Em]szavakat[Am]egybeírva[Dm7]semtörik[G7sus4]szét',
    '[C]And the mor[Cmaj7]ning keeps the [F#m7b5]mel[B7]o[Em]dy we lost',
  ]),
  section('Outro', ['Halkan elcsendes[F]ül[G][C]']),
];
