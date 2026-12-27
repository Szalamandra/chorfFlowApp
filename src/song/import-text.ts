// Turns pasted text with chords above or inside the words into sections. See "Pasted text" in PLAN.md.
import { parseChord, type ChordNaming } from '@/music/chord';
import { countLetters, splitLetters } from '@/music/graphemes';

import type { Chord, LyricLine, Section } from './schema';

export type LineRole = 'chords' | 'words';
export type SourceLine = { line: number; role: LineRole | 'inline' | 'label' };
export type ImportOptions = {
  naming: ChordNaming;
  newId: () => string;
  /** Lines switched by hand, by their number in the pasted text. */
  roles?: ReadonlyMap<number, LineRole>;
};
export type ImportedText = {
  sections: Section[];
  /** For each line and labelled section: the pasted line that decides how it is read. */
  sources: Map<string, SourceLine>;
};

type Placed = { column: number; chord: Chord };
type Reading =
  | { role: 'blank' }
  | { role: 'label'; label: string; chords: Placed[] }
  | { role: 'chords'; chords: Placed[] }
  | { role: 'inline'; text: string; chords: Placed[] }
  /** `tab` lines are words that never take the chords of the line above. */
  | { role: 'words'; text: string; tab: boolean };

const TAB_WIDTH = 8;
const MAX_CHORD = 40;
const MARK = /^(?:[|:/\\\-–—.,·%*()]+|\(?(?:x\d+|\d+x)\)?|\(?N\.?\s?C\.?\)?)$/iu;
const TAB_LINE = /^\s*(?:[A-Ha-h][#b]?)?\s*[|:].*-{2}|-{4}.*\||\|.*-{4}/u;
/** Whether a line of plain text looks like one string of a guitar tab. */
export const isTabLine = (text: string) => TAB_LINE.test(text);

const NAMES =
  'intro|verse|pre-?\\s?chorus|chorus|post-?\\s?chorus|refrain|hook|bridge|break|solo|interlude|instrumental|outro|ending|coda|tag|' +
  'bevezeto|elojatek|versszak|versszakasz|verze|vers|elorefren|refren|atkoto|hid|szolo|kozjatek|utojatek|befejezes|levezetes|zaras';
const LABEL = new RegExp(`^(?:\\d+\\s*\\.?\\s*)?(?:${NAMES})(?:\\s*\\d+\\.?|\\s+[a-z])?(?:\\s*\\(?(?:x\\d+|\\d+x)\\)?)?\\s*:?$`, 'iu');

const withoutAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');
const isRealChord = (chord: Chord | null): chord is Chord => chord !== null && 'root' in chord && chord.suffix.length <= MAX_CHORD;

/** Composes accents, turns tab characters into spaces up to the next column, and removes invisible characters. */
function clean(line: string): string {
  let result = '';
  let column = 0;
  for (const letter of splitLetters(line.normalize('NFC').replace(/[\u200B\u2060\uFEFF]/gu, '').replace(/[\u00A0\u2007\u202F]/gu, ' '))) {
    const added = letter === '\t' ? ' '.repeat(TAB_WIDTH - (column % TAB_WIDTH)) : letter;
    result += added;
    column += letter === '\t' ? added.length : 1;
  }
  return result.trimEnd();
}

/** Splits "(Am" or "|G|" into the chord and its marks. Parentheses inside a chord, as in C(add9), stay. */
function splitItem(item: string): string[] {
  if (MARK.test(item)) return [item];
  const before = /^[(|:]+/u.exec(item)?.[0] ?? '';
  let chord = item.slice(before.length);
  let after = '';
  for (;;) {
    const last = chord.at(-1);
    const unmatched = last === ')' && chord.split(')').length > chord.split('(').length;
    if (!last || !(last === '|' || last === ':' || unmatched)) break;
    after = last + after;
    chord = chord.slice(0, -1);
  }
  return [before, chord, after].filter(Boolean);
}

/** Reads a line as chords and marks. Gives null if anything else is on it, unless it is forced. */
function readChords(text: string, naming: ChordNaming, offset = 0, forced = false): Placed[] | null {
  const placed: Placed[] = [];
  let column = offset;
  let found = forced;
  for (const part of text.split(/(\s+)/u)) {
    if (part.trim() !== '') {
      const items = splitItem(part);
      // Marks that touch a chord share its place, so they can't pull a word apart.
      const before = items.length > 1 && MARK.test(items[0] ?? '') ? countLetters(items[0] ?? '') : 0;
      for (const item of items) {
        const chord = MARK.test(item) ? { text: item } : parseChord(item, naming);
        if (isRealChord(chord)) found = true;
        else if (!MARK.test(item) && !forced) return null;
        if (countLetters(item) > MAX_CHORD || item.length > MAX_CHORD) return null;
        if (chord) placed.push({ column: column + before, chord });
      }
    }
    column += countLetters(part);
  }
  return found && placed.length > 0 ? placed : null;
}

/** Reads chords in square brackets. Brackets with anything else stay in the words. */
function readInline(line: string, naming: ChordNaming): { text: string; chords: Placed[] } | null {
  let text = '';
  const chords: Placed[] = [];
  for (const part of line.split(/(\[[^[\]]*\])/u)) {
    const inside = /^\[(.*)\]$/u.exec(part)?.[1]?.trim();
    const chord = inside ? parseChord(inside, naming) : null;
    const isMark = inside !== undefined && inside !== '' && MARK.test(inside) && inside.length <= MAX_CHORD;
    if (isRealChord(chord)) chords.push({ column: countLetters(text), chord });
    else if (isMark) chords.push({ column: countLetters(text), chord: { text: inside } });
    else text += part;
  }
  return chords.some(({ chord }) => isRealChord(chord)) ? { text, chords } : null;
}

function readLabel(line: string, naming: ChordNaming): { label: string; chords: Placed[] } | null {
  const text = line.trim();
  const bracketed = /^\[([^[\]]+)\]\s*:?\s*(.*)$/u.exec(text);
  const named = /^([^:]+):\s*(.*)$/u.exec(text);
  const isName = (label: string) => LABEL.test(withoutAccents(label.trim()));

  if (bracketed?.[1]?.trim() && !isRealChord(parseChord(bracketed[1], naming)) && !MARK.test(bracketed[1].trim())) {
    const label = bracketed[1].trim().replace(/\s*:$/u, '');
    if (!bracketed[2]) return { label, chords: [] };
    const chords = readChords(bracketed[2], naming) ?? onlyBracketed(bracketed[2], naming);
    if (chords) return { label, chords };
  }
  if (isName(text)) return { label: text.replace(/\s*:$/u, ''), chords: [] };
  if (named?.[1] && named[2] && isName(named[1])) {
    const chords = readChords(named[2], naming) ?? onlyBracketed(named[2], naming);
    if (chords) return { label: named[1].trim(), chords };
  }
  return null;
}

function onlyBracketed(text: string, naming: ChordNaming): Placed[] | null {
  const inline = readInline(text, naming);
  return inline && inline.text.trim() === '' ? inline.chords : null;
}

function readLine(line: string, naming: ChordNaming, role: LineRole | undefined): Reading {
  if (line.trim() === '') return { role: 'blank' };
  const tab = isTabLine(line);
  if (role === 'words') return { role: 'words', text: line, tab };
  if (role === 'chords') {
    const chords = readChords(line, naming, 0, true);
    return chords ? { role: 'chords', chords } : { role: 'words', text: line, tab };
  }
  if (tab) return { role: 'words', text: line, tab };
  const label = readLabel(line, naming);
  if (label) return { role: 'label', ...label };
  const chords = readChords(line, naming);
  if (chords) return { role: 'chords', chords };
  const inline = readInline(line, naming);
  return inline ? { role: 'inline', ...inline } : { role: 'words', text: line, tab: false };
}

const splitLines = (text: string) => text.split(/\r\n|\r|\n/u).map(clean);

export function importText(text: string, { naming, newId, roles }: ImportOptions): ImportedText {
  const lines = splitLines(text).map((line, i) => readLine(line, naming, roles?.get(i)));
  const sections: Section[] = [];
  const sources: ImportedText['sources'] = new Map();
  let open: Section | null = null;

  const section = (label = ''): Section => {
    const added: Section = { id: newId(), label, blocks: [] };
    sections.push(added);
    return added;
  };
  const add = (words: string, chords: Placed[], source: SourceLine, snap: boolean) => {
    // Tab lines keep their spaces, because their columns have a meaning.
    const start = words.length - words.trimStart().length;
    const letters = splitLetters(words.trim());
    const place = (column: number) => {
      let at = Math.max(0, Math.min(column - start, letters.length));
      while (snap && at < letters.length && letters[at]?.trim() === '') at++;
      return at;
    };
    const line: LyricLine = {
      type: 'lyric',
      id: newId(),
      text: letters.join(''),
      chords: chords.map(({ column, chord }) => ({ id: newId(), at: place(column), chord })),
    };
    open ??= section();
    open.blocks.push(line);
    sources.set(line.id, source);
  };

  for (let i = 0; i < lines.length; i++) {
    const reading = lines[i];
    const next = lines[i + 1];
    if (!reading || reading.role === 'blank') {
      // A label keeps the lines under it, even after a blank line.
      if (open && (open.blocks.length > 0 || open.label === '')) open = null;
    } else if (reading.role === 'label') {
      open = section(reading.label);
      sources.set(open.id, { line: i, role: 'label' });
      if (reading.chords.length > 0) add('', reading.chords, { line: i, role: 'label' }, true);
    } else if (reading.role === 'chords') {
      const under = next?.role === 'words' && !next.tab ? next.text : '';
      add(under, reading.chords, { line: i, role: 'chords' }, true);
      if (under) i++;
    } else if (reading.role === 'inline') {
      add(reading.text, reading.chords, { line: i, role: 'inline' }, false);
    } else {
      add(reading.text, [], { line: i, role: 'words' }, false);
    }
  }
  return { sections, sources };
}

/** True when the text has chords that only Hungarian naming can read, such as H7. */
export function usesHungarianNames(text: string): boolean {
  return splitLines(text).some((line) => {
    const read = (naming: ChordNaming) => {
      const reading = readLine(line, naming, undefined);
      return 'chords' in reading ? reading.chords.filter(({ chord }) => 'root' in chord).length : 0;
    };
    return read('hungarian') > read('english');
  });
}

/** Moves the lines switched by hand along when the pasted text is edited above or below them. */
export function moveRoles(before: string, after: string, roles: ReadonlyMap<number, LineRole>): Map<number, LineRole> {
  const [old, next] = [splitLines(before), splitLines(after)];
  const shorter = Math.min(old.length, next.length);
  let top = 0;
  while (top < shorter && old[top] === next[top]) top++;
  let bottom = 0;
  while (bottom < shorter - top && old.at(-1 - bottom) === next.at(-1 - bottom)) bottom++;

  const moved = new Map<number, LineRole>();
  for (const [line, role] of roles) {
    if (line < top) moved.set(line, role);
    else if (line >= old.length - bottom) moved.set(line + next.length - old.length, role);
  }
  return moved;
}
