import { Pressable, Text, View } from 'react-native';

import { formatChord, type ChordNaming } from '@/music/chord';
import { importText, moveRoles, usesHungarianNames, type ImportedText, type LineRole, type SourceLine } from '@/song/import-text';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

import { Button } from './button';
import { ChoiceRow } from './choice-row';
import { Field } from './field';
import { Note } from './note';
import { SongLine } from './song-line';

export type Pasted = {
  text: string;
  naming: ChordNaming;
  /** Lines switched by hand between chords and words. */
  roles: ReadonlyMap<number, LineRole>;
};

/** Reads the pasted text as sections. Without `newId`, the IDs are only good for looking at them. */
export function readPasted({ text, naming, roles }: Pasted, newId?: () => string): ImportedText {
  let id = 0;
  return importText(text, { naming, roles, newId: newId ?? (() => String(++id)) });
}

/** A field for lyrics with chords, and how they will be saved. */
export function PastedText({ pasted, onChange }: { pasted: Pasted; onChange: (pasted: Pasted) => void }) {
  const styles = useStyles();
  const { text, roles } = pasted;
  return (
    <>
      <Field
        label="Lyrics and chords"
        help="Type or paste the words, with chords above them or inside them like [Am]. A blank line starts a new section."
        value={text}
        multiline
        autoCorrect={false}
        style={styles.paste}
        onChangeText={(next) => onChange({ ...pasted, text: next, roles: moveRoles(text, next, roles) })}
      />
      {text.trim() !== '' && (
        <PastedPreview
          {...pasted}
          onNaming={(naming) => onChange({ ...pasted, naming })}
          onSwitch={({ line, role }) => {
            const next = new Map(roles);
            if (!next.delete(line)) next.set(line, role === 'words' ? 'chords' : 'words');
            onChange({ ...pasted, roles: next });
          }}
        />
      )}
    </>
  );
}

type PreviewProps = Pasted & {
  onNaming: (naming: ChordNaming) => void;
  onSwitch: (source: SourceLine) => void;
};

/** Shows how the text will be saved, and lets a line be switched when it was read wrongly. */
function PastedPreview({ text, naming, roles, onNaming, onSwitch }: PreviewProps) {
  const styles = useStyles();
  const fontSize = 17 * useTextScale();
  const { sections, sources } = readPasted({ text, naming, roles });
  const switchLine = (key: string) => {
    const source = sources.get(key);
    if (source) onSwitch(source);
  };
  return (
    <View style={styles.pasted}>
      {(naming === 'hungarian' || /[A-H]/.test(text)) && (
        <ChoiceRow
          label="Chord names in this text"
          value={naming}
          onChange={onNaming}
          options={[
            { value: 'english', label: 'English' },
            { value: 'hungarian', label: 'Hungarian' },
          ]}
        />
      )}
      {naming === 'english' && usesHungarianNames(text) && (
        <View style={styles.hint}>
          <Note kind="warning">This text has H chords, so it probably uses Hungarian names, where B means Bb.</Note>
          <Button label="Use Hungarian names" onPress={() => onNaming('hungarian')} />
        </View>
      )}
      <Text style={styles.heading}>How it will be saved</Text>
      <Note>Tap a line to switch it between chords and words.</Note>
      <View style={styles.sheet}>
        {sections.map((section) => (
          <View key={section.id} style={styles.section}>
            {section.label !== '' && (
              <Pressable accessibilityRole="button" onPress={() => switchLine(section.id)}>
                <Text style={styles.label}>{section.label}</Text>
              </Pressable>
            )}
            {section.blocks.map(
              (block) =>
                block.type === 'lyric' && (
                  <Pressable key={block.id} accessibilityRole="button" onPress={() => switchLine(block.id)} style={styles.line}>
                    <SongLine text={block.text} chords={block.chords.map((c) => ({ at: c.at, name: formatChord(c.chord, naming) }))} fontSize={fontSize} />
                  </Pressable>
                ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  // Equal letter widths, so typed chords stand above the right letters.
  paste: { minHeight: 220, fontFamily: 'monospace', fontSize: 15 },
  pasted: { gap: 10 },
  hint: { gap: 8 },
  heading: { color: c.text, fontSize: 16, fontWeight: '600', marginTop: 8 },
  sheet: { gap: 20, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  section: { gap: 4 },
  label: { color: c.textSecondary, fontSize: 15, fontWeight: '700', paddingVertical: 6 },
  line: { paddingVertical: 3 },
}));
