// Written from "Pasted text", "Chord position" and "Chords" in PLAN.md, not from the implementation.
import { type ChordNaming, formatChord } from '@/music/chord';
import { importText, type LineRole, usesHungarianNames } from '@/song/import-text';
import { SCHEMA_VERSION, type Section, songSchema } from '@/song/schema';

function run(text: string, naming: ChordNaming = 'english', roles?: [number, LineRole][]) {
  let count = 0;
  return importText(text, {
    naming,
    newId: () => `id-${++count}`,
    roles: roles ? new Map(roles) : undefined,
  });
}

type Line = [string, [number, string][]];

// Chords are shown in the stored (English) spelling.
function shape(sections: Section[]) {
  return sections.map((section) => ({
    label: section.label,
    lines: section.blocks.map((block): Line => {
      if (block.type !== 'lyric') throw new Error(`Unexpected ${block.type} block`);
      return [block.text, block.chords.map((c): [number, string] => [c.at, formatChord(c.chord, 'english')])];
    }),
  }));
}

const read = (text: string, naming?: ChordNaming, roles?: [number, LineRole][]) =>
  shape(run(text, naming, roles).sections);

const one = (...lines: Line[]) => [{ label: '', lines }];

const storedChords = (text: string, naming: ChordNaming = 'english') =>
  run(text, naming).sections.flatMap((s) =>
    s.blocks.flatMap((b) => (b.type === 'lyric' ? b.chords.map((c) => c.chord) : [])),
  );

describe('chords above words', () => {
  test('each chord goes to the letter below it', () => {
    expect(read('Am    F     G\nriver under stone')).toEqual(
      one(['river under stone', [[0, 'Am'], [6, 'F'], [12, 'G']]]),
    );
  });

  test('a chord can sit inside a word', () => {
    expect(read('  C    G\nriver under stone')).toEqual(one(['river under stone', [[2, 'C'], [7, 'G']]]));
  });

  test('above a space, it goes to the start of the next word', () => {
    expect(read('     D\nriver under')).toEqual(one(['river under', [[6, 'D']]]));
  });

  test('several chords above one gap share the next word, in order', () => {
    expect(read('    C G\none    two')).toEqual(one(['one    two', [[7, 'C'], [7, 'G']]]));
  });

  test('before the first letter, it goes to the first letter', () => {
    expect(read('C\n     morning')).toEqual(one(['morning', [[0, 'C']]]));
  });

  test('past the end of the line, it goes after the last letter', () => {
    expect(read('C         G  D\ngo now')).toEqual(one(['go now', [[0, 'C'], [6, 'G'], [6, 'D']]]));
  });

  test('spaces at both ends of the words are removed and the chords shift', () => {
    expect(read('   C       G\n   morning light   ')).toEqual(one(['morning light', [[0, 'C'], [8, 'G']]]));
  });

  test('a chord above removed trailing spaces goes after the last letter', () => {
    expect(read('     E\nsun        ')).toEqual(one(['sun', [[3, 'E']]]));
  });

  test('a tab character in the chord line reaches to the next multiple of 8', () => {
    expect(read('C\tG\nabcdefghijkl')).toEqual(one(['abcdefghijkl', [[0, 'C'], [8, 'G']]]));
    expect(read('Am\t\tF\none two three four five')).toEqual(
      one(['one two three four five', [[0, 'Am'], [16, 'F']]]),
    );
  });

  test('a leading tab in the words counts as 8 columns and is removed', () => {
    expect(read('        C G\n\thello')).toEqual(one(['hello', [[0, 'C'], [2, 'G']]]));
  });
});

describe('visible characters', () => {
  const text = 'árnyék őrzi'.normalize('NFC');
  const pasted = `    Am Dm\n${text}`;

  test('an accented letter counts as one', () => {
    expect(read(pasted)).toEqual(one([text, [[4, 'Am'], [7, 'Dm']]]));
  });

  test('letters typed with a separate accent give the same NFC result', () => {
    expect(read(pasted.normalize('NFD'))).toEqual(one([text, [[4, 'Am'], [7, 'Dm']]]));
  });

  test('an emoji, also a joined one, counts as one', () => {
    expect(read('C  G\n🌙👨‍👩‍👧 sky')).toEqual(one(['🌙👨‍👩‍👧 sky', [[0, 'C'], [3, 'G']]]));
  });
});

describe('chord-only lines', () => {
  test('of two chord lines in a row, only the second goes onto the words', () => {
    expect(read('Am  F\nC    G\nslow tide')).toEqual(
      one(['', [[0, 'Am'], [0, 'F']]], ['slow tide', [[0, 'C'], [5, 'G']]]),
    );
  });

  test('a chord line at the end of the text', () => {
    expect(read('slow tide\nAm   F')).toEqual(one(['slow tide', []], ['', [[0, 'Am'], [0, 'F']]]));
  });

  test('a chord line before a blank line does not reach the words after it', () => {
    expect(read('Am   F\n\nslow tide')).toEqual([
      { label: '', lines: [['', [[0, 'Am'], [0, 'F']]]] },
      { label: '', lines: [['slow tide', []]] },
    ]);
  });

  test('a chord line before a label stays in its own section', () => {
    expect(read('Am F\nChorus:\nslow tide')).toEqual([
      { label: '', lines: [['', [[0, 'Am'], [0, 'F']]]] },
      { label: 'Chorus', lines: [['slow tide', []]] },
    ]);
  });

  test('a chord line before a line with inline chords is not merged into it', () => {
    expect(read('Am F\n[C]slow tide')).toEqual(one(['', [[0, 'Am'], [0, 'F']]], ['slow tide', [[0, 'C']]]));
  });
});

describe('marks, brackets and bar lines', () => {
  test('marks are kept as { text } chords in their place', () => {
    const text = '| Am | F | x2 N.C.';
    expect(read(text)).toEqual(
      one(['', ['|', 'Am', '|', 'F', '|', 'x2', 'N.C.'].map((c): [number, string] => [0, c])]),
    );
    const stored = storedChords(text);
    expect(stored[0]).toEqual({ text: '|' });
    expect(stored[1]).toMatchObject({ root: 'A', suffix: 'm' });
    expect(stored[5]).toEqual({ text: 'x2' });
    expect(stored[6]).toEqual({ text: 'N.C.' });
  });

  test('brackets and bar lines that touch a chord become marks of their own', () => {
    expect(storedChords('(Am F)')).toEqual([
      { text: '(' },
      { root: 'A', suffix: 'm' },
      { root: 'F', suffix: '' },
      { text: ')' },
    ]);
    expect(storedChords('|G|')).toEqual([{ text: '|' }, { root: 'G', suffix: '' }, { text: '|' }]);
  });

  test('parentheses that belong to the chord stay part of it', () => {
    expect(storedChords('C(add9)')).toEqual([{ root: 'C', suffix: '(add9)' }]);
    expect(storedChords('(C(add9))')).toEqual([{ text: '(' }, { root: 'C', suffix: '(add9)' }, { text: ')' }]);
  });

  test('a line with marks but no chord is words', () => {
    expect(read('N.C. x2 |\nslow tide')).toEqual(one(['N.C. x2 |', []], ['slow tide', []]));
  });

  test('words that only start with a chord letter are not a chord line', () => {
    expect(read('Come Every Dancer\nA garden gate')).toEqual(
      one(['Come Every Dancer', []], ['A garden gate', []]),
    );
  });
});

describe('chords inside the words', () => {
  test('are read at exactly the place where they stand', () => {
    expect(read('[Am]Hello [F]wor[G]ld[C]')).toEqual(
      one(['Hello world', [[0, 'Am'], [6, 'F'], [9, 'G'], [11, 'C']]]),
    );
  });

  test('a chord between two spaces stays between them', () => {
    expect(read('Hello [Am] world')).toEqual(one(['Hello  world', [[6, 'Am']]]));
  });

  test('trimming the words shifts inline chords', () => {
    expect(read('  [Am]bye [C]')).toEqual(one(['bye', [[0, 'Am'], [3, 'C']]]));
  });

  test('positions after accented letters count visible characters', () => {
    expect(read('őr[Em]zöm'.normalize('NFD'))).toEqual(one(['őrzöm'.normalize('NFC'), [[2, 'Em']]]));
  });

  test('brackets without a chord stay in the words', () => {
    expect(read('la [softly] [G]la')).toEqual(one(['la [softly] la', [[12, 'G']]]));
  });

  test('a line with only bracketed chords is a chord-only line', () => {
    expect(read('[Am] [F] [C]')).toEqual(one(['', [[0, 'Am'], [0, 'F'], [0, 'C']]]));
    expect(read('[G]')).toEqual(one(['', [[0, 'G']]]));
  });
});

describe('sections and labels', () => {
  test('a blank line starts a new unnamed section, however many there are', () => {
    expect(read('\n\nfirst line\n\n   \n\nsecond line\n\n')).toEqual([
      { label: '', lines: [['first line', []]] },
      { label: '', lines: [['second line', []]] },
    ]);
  });

  test.each([
    ['[Verse 1]', 'Verse 1'],
    ['Verse 1', 'Verse 1'],
    ['Chorus:', 'Chorus'],
    ['Refrén', 'Refrén'],
    ['2. versszak', '2. versszak'],
    ['[My own part]', 'My own part'],
  ])('the label line %s is stored as %s', (line, label) => {
    expect(read(`first line\n${line}\nsecond line`)).toEqual([
      { label: '', lines: [['first line', []]] },
      { label, lines: [['second line', []]] },
    ]);
  });

  test('a blank line followed by a label makes only one new section', () => {
    expect(read('first line\n\nChorus:\nsecond line')).toEqual([
      { label: '', lines: [['first line', []]] },
      { label: 'Chorus', lines: [['second line', []]] },
    ]);
  });

  test('a label with nothing under it is kept as an empty section', () => {
    expect(read('[Chorus]\n[Verse 2]\nwords here\n\nRefrén:')).toEqual([
      { label: 'Chorus', lines: [] },
      { label: 'Verse 2', lines: [['words here', []]] },
      { label: 'Refrén', lines: [] },
    ]);
  });

  test('a label may share its line with chords', () => {
    expect(read('Intro: Am F C\nslow tide')).toEqual([
      { label: 'Intro', lines: [['', [[0, 'Am'], [0, 'F'], [0, 'C']]], ['slow tide', []]] },
    ]);
    expect(read('Refrén: C G')).toEqual([{ label: 'Refrén', lines: [['', [[0, 'C'], [0, 'G']]]] }]);
  });

  test('a known name inside a longer line of words is not a label', () => {
    expect(read('Chorus of birds at dawn')).toEqual(one(['Chorus of birds at dawn', []]));
  });
});

describe('guitar tab lines', () => {
  test('stay plain text lines', () => {
    const tab = ['e|---0---2---|', 'B|---1---3---|', 'G|---0---2---|', 'D|---2---0---|', 'A|---3-------|', 'E|-----------|'];
    expect(read(tab.join('\n'))).toEqual(one(...tab.map((line): Line => [line, []])));
  });

  test('a chord line above a tab line stays a chord-only line', () => {
    expect(read('C  G\ne|---0---|')).toEqual(one(['', [[0, 'C'], [0, 'G']]], ['e|---0---|', []]));
  });
});

describe('chord naming', () => {
  test('Hungarian H7 stores B7, and B or Bb stores Bb', () => {
    expect(storedChords('H7 B Bb', 'hungarian')).toEqual([
      { root: 'B', suffix: '7' },
      { root: 'Bb', suffix: '' },
      { root: 'Bb', suffix: '' },
    ]);
  });

  test('English B stays B, above words and inline', () => {
    expect(read('B\nslow [Bb]tide')).toEqual(one(['', [[0, 'B']]], ['slow tide', [[5, 'Bb']]]));
    expect(read('B\nslow tide')).toEqual(one(['slow tide', [[0, 'B']]]));
  });

  test('Hungarian naming applies to inline chords and slash bass', () => {
    expect(read('[G/H]slow [Hm]tide', 'hungarian')).toEqual(one(['slow tide', [[0, 'G/B'], [5, 'Bm']]]));
  });

  test('usesHungarianNames is true for H chords in chord lines or brackets', () => {
    expect(usesHungarianNames('H7   Em\nslow tide')).toBe(true);
    expect(usesHungarianNames('slow [Hm]tide')).toBe(true);
  });

  test('usesHungarianNames is false without them', () => {
    expect(usesHungarianNames('')).toBe(false);
    expect(usesHungarianNames('Am  B  G\nHappy Hills at Home')).toBe(false);
    expect(usesHungarianNames('[Am]Here [G]now')).toBe(false);
  });
});

describe('line endings and empty input', () => {
  test.each(['\r\n', '\r'])('line ending %j works like a newline', (end) => {
    expect(read(['Am   F', 'slow tide', '', 'deep sea'].join(end))).toEqual([
      { label: '', lines: [['slow tide', [[0, 'Am'], [5, 'F']]]] },
      { label: '', lines: [['deep sea', []]] },
    ]);
  });

  test('empty and blank-only input give no sections', () => {
    expect(run('').sections).toEqual([]);
    expect(run('  \n\t\r\n\n   ').sections).toEqual([]);
  });
});

describe('lines switched by hand', () => {
  test("'words' keeps a chord line as plain text", () => {
    expect(read('Am   F\nslow tide', 'english', [[0, 'words']])).toEqual(one(['Am   F', []], ['slow tide', []]));
  });

  test("'words' keeps brackets, and a label line is not a label", () => {
    expect(read('[Chorus]\n[Am]slow tide\nVerse 1', 'english', [[0, 'words'], [1, 'words'], [2, 'words']])).toEqual(
      one(['[Chorus]', []], ['[Am]slow tide', []], ['Verse 1', []]),
    );
  });

  test("'chords' reads every item on the line as a chord or mark", () => {
    expect(read('Am Coda G\nslow tide', 'english', [[0, 'chords']])).toEqual(
      one(['slow tide', [[0, 'Am'], [3, 'Coda'], [8, 'G']]]),
    );
  });

  test("'chords' works on a line with marks only", () => {
    expect(read('N.C. x2', 'english', [[0, 'chords']])).toEqual(one(['', [[0, 'N.C.'], [0, 'x2']]]));
  });

  test('line numbers count from 0 over CRLF, CR and blank lines', () => {
    expect(read('one\r\n\r\nAm F\rtwo', 'english', [[2, 'words']])).toEqual([
      { label: '', lines: [['one', []]] },
      { label: '', lines: [['Am F', []], ['two', []]] },
    ]);
  });
});

describe('sources', () => {
  test('name the deciding line and how it is read, for blocks and labelled sections', () => {
    const { sections, sources } = run('[Verse 1]\nAm   F\nslow tide\n[C]deep sea\nplain words\n\nG D');
    const [verse, last] = sections;
    expect(sources.get(verse!.id)).toEqual({ line: 0, role: 'label' });
    expect(verse!.blocks.map((b) => sources.get(b.id))).toEqual([
      { line: 1, role: 'chords' },
      { line: 3, role: 'inline' },
      { line: 4, role: 'words' },
    ]);
    expect(sources.get(last!.blocks[0]!.id)).toEqual({ line: 6, role: 'chords' });
  });

  test('a line switched to words is reported as words', () => {
    const { sections, sources } = run('Am F', 'english', [[0, 'words']]);
    expect(sources.get(sections[0]!.blocks[0]!.id)).toEqual({ line: 0, role: 'words' });
  });
});

describe('a whole song', () => {
  const pasted = [
    'Intro: | Am  F | x2',
    '',
    'Verse 1',
    'C        G',
    'Paper boats go sailing',
    'Dm',
    'Am    E',
    'under the [quiet] bridge',
    '',
    '[Chorus]',
    '[F]Lantern, [G]lantern',
    'e|---0---|',
    '',
    'Outro:',
  ].join('\n');

  test('has unique IDs and is valid under songSchema', () => {
    const { sections } = run(pasted);
    const ids = sections.flatMap((s) => [
      s.id,
      ...s.blocks.flatMap((b) => [b.id, ...(b.type === 'lyric' ? b.chords.map((c) => c.id) : [])]),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const value of ids) expect(value).toMatch(/^id-\d+$/);

    const result = songSchema.safeParse({
      schemaVersion: SCHEMA_VERSION,
      id: '123e4567-e89b-42d3-a456-426614174000',
      meta: {
        title: 'Paper Boats',
        kind: 'lyrics',
        timeSignature: { beats: 4, unit: 4 },
        capo: 0,
        links: [],
        notes: '',
      },
      sections,
    });
    expect(result.success).toBe(true);
  });

  test('loses no pasted word or chord', () => {
    expect(read(pasted)).toEqual([
      {
        label: 'Intro',
        lines: [['', ['|', 'Am', 'F', '|', 'x2'].map((c): [number, string] => [0, c])]],
      },
      {
        label: 'Verse 1',
        lines: [
          ['Paper boats go sailing', [[0, 'C'], [9, 'G']]],
          ['', [[0, 'Dm']]],
          ['under the [quiet] bridge', [[0, 'Am'], [6, 'E']]],
        ],
      },
      {
        label: 'Chorus',
        lines: [
          ['Lantern, lantern', [[0, 'F'], [9, 'G']]],
          ['e|---0---|', []],
        ],
      },
      { label: 'Outro', lines: [] },
    ]);
  });
});
