import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { contentsFor, firstChoice, switchesFor, withContent, type PdfContent, type PdfView } from '@/pdf/content';
import { canShare, printPdf, sharePdf } from '@/pdf/print';
import type { PrintedSong } from '@/pdf/template';
import { messageOf } from '@/problem';
import type { PdfPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import type { Parts } from '@/song/view';
import { themed } from '@/theme';

import { Button } from './button';
import { ChoiceRow } from './choice-row';
import { Note } from './note';
import { NotationRows } from './notation-rows';
import { SwitchRow, TextSizeRow } from './setting-rows';

const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24];
const CONTENTS: Record<PdfContent, string> = {
  screen: 'As on screen',
  lyrics: 'Lyrics',
  chords: 'Chords',
  guitar: 'Guitar sheet',
  tab: 'Guitar tab',
  piano: 'Piano sheet',
  notes: 'Piano notes',
  full: 'Full arrangement',
};

/** `warning` is shown after the PDF is made, for songs that had to be left out. */
export type PdfSource = { songs: PrintedSong[]; book: string | null; name: string; warning?: string };

type Props = {
  /** What the song page shows, or null for a songbook. */
  view: PdfView | null;
  /** What the song has. A songbook can always have both. */
  parts: Parts;
  /** Reads the songs at the moment the PDF is made. */
  load: () => Promise<PdfSource>;
  /** Why no PDF can be made yet. */
  missing?: string;
  /** Shown above the choices. */
  children?: ReactNode;
};

/** The choices for a PDF, with the buttons that make it. */
export function PdfPage({ view, parts, load, missing, children }: Props) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const { pdf, chordNaming: naming } = settings;
  const [choice, setChoice] = useState(() => firstChoice(view, pdf.diagramsAt));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'danger' | 'warning'; text: string } | null>(null);

  const switches = switchesFor(parts, choice.content, view);

  const fail = (what: string) => (error: unknown) =>
    setNote({ kind: 'danger', text: `${what}: ${messageOf(error)}` });
  const change = (changes: Partial<PdfPrefs>) => {
    update({ pdf: { ...pdf, ...changes } }).catch(fail('Not saved'));
  };

  const make = async (send: typeof printPdf) => {
    setBusy(true);
    setNote(null);
    try {
      const { name, warning, ...source } = await load();
      await send({ ...source, choice, page: pdf, naming }, name);
      if (warning) setNote({ kind: 'warning', text: warning });
    } catch (error) {
      fail('The PDF could not be made')(error);
    }
    setBusy(false);
  };

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={[styles.choices, { paddingLeft: 16 + left, paddingRight: 16 + right }]} keyboardShouldPersistTaps="handled">
        {children}
        <ChoiceRow label="Content" value={choice.content} onChange={(content) => setChoice(withContent(choice, content, view, pdf.diagramsAt))} options={contentsFor(parts, view).map((value) => ({ value, label: CONTENTS[value] }))} />
        <ChoiceRow
          label="Chord diagrams"
          value={choice.diagrams}
          onChange={(diagrams) => {
            setChoice({ ...choice, diagrams });
            if (diagrams !== 'off') change({ diagramsAt: diagrams });
          }}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'top', label: 'Under the title' },
            { value: 'last', label: 'Last page' },
          ]}
        />
        <View>
          <SwitchRow label="Song details" value={choice.details} onChange={(details) => setChoice({ ...choice, details })} />
          <SwitchRow label="Section labels" value={choice.labels} onChange={(labels) => setChoice({ ...choice, labels })} />
          {switches.tabs && <SwitchRow label="Guitar tabs" value={choice.tabs} onChange={(tabs) => setChoice({ ...choice, tabs })} />}
          {switches.piano && <SwitchRow label="Piano notes" value={choice.piano} onChange={(piano) => setChoice({ ...choice, piano })} />}
          {choice.notation && (switches.piano ? choice.piano : choice.content === 'notes') && <NotationRows value={choice.notation} onChange={(notation) => setChoice({ ...choice, notation })} />}
          <TextSizeRow sizes={SIZES} value={pdf.fontSize} onChange={(fontSize) => change({ fontSize })} />
        </View>
        <ChoiceRow
          label="Columns"
          value={pdf.columns}
          onChange={(columns) => change({ columns })}
          options={[
            { value: 1, label: 'One' },
            { value: 2, label: 'Two' },
          ]}
        />
        <ChoiceRow
          label="Layout"
          value={pdf.sideways ? 'sideways' : 'upright'}
          onChange={(layout) => change({ sideways: layout === 'sideways' })}
          options={[
            { value: 'upright', label: 'Upright' },
            { value: 'sideways', label: 'Sideways' },
          ]}
        />
        <ChoiceRow
          label="Paper"
          value={pdf.paper}
          onChange={(paper) => change({ paper })}
          options={[
            { value: 'a4', label: 'A4' },
            { value: 'letter', label: 'US Letter' },
          ]}
        />
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: 12 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }]}>
        {note && <Note kind={note.kind}>{note.text}</Note>}
        {missing && <Note>{missing}</Note>}
        <View style={styles.buttons}>
          <View style={styles.main}>
            <Button label={busy ? 'Making the PDF…' : 'Preview and print'} kind="main" disabled={busy || missing !== undefined} onPress={() => make(printPdf)} />
          </View>
          {canShare && <Button label="Share" disabled={busy || missing !== undefined} onPress={() => make(sharePdf)} />}
        </View>
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  choices: { paddingTop: 16, paddingBottom: 40, gap: 22 },
  footer: { paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border },
  buttons: { flexDirection: 'row', gap: 8 },
  main: { flex: 1 },
}));
