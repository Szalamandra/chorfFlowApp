import { Pressable, Text, View } from 'react-native';

import { useSettings } from '@/settings/settings-context';
import type { DetailsForm, DetailsProblems } from '@/song/details';
import { themed, useColors } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

import { Button } from './button';
import { ChoiceRow } from './choice-row';
import { Field } from './field';
import { Icon } from './icon';

type Props = {
  form: DetailsForm;
  problems: DetailsProblems;
  onChange: (changes: Partial<DetailsForm>) => void;
};

const KINDS = [
  { kind: 'lyrics', name: 'With lyrics', about: 'Words with chords. You can add tabs and piano notes too.' },
  { kind: 'instrumental', name: 'Instrumental', about: 'Without words, for guitar or piano.' },
] as const;

/** The first choice for a new song. */
export function KindCards({ form, onChange }: Omit<Props, 'problems'>) {
  const styles = useStyles();
  const textScale = useTextScale();
  const { accentText } = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Type of song" style={styles.cards}>
      {KINDS.map(({ kind, name, about }) => {
        const chosen = form.kind === kind;
        return (
          <Pressable
            key={kind}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: chosen }}
            style={[styles.card, { flexBasis: 150 * textScale }, chosen && styles.chosen]}
            onPress={() => onChange({ kind })}>
            <Icon name={kind === 'lyrics' ? 'words' : 'guitar'} size={34} color={accentText} />
            <Text style={styles.cardName}>{name}</Text>
            <Text style={styles.about}>{about}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The type of a song that exists already. */
export function KindField({ form, onChange }: Omit<Props, 'problems'>) {
  return <ChoiceRow label="Type" value={form.kind} onChange={(kind) => onChange({ kind })} options={KINDS.map(({ kind, name }) => ({ value: kind, label: name }))} />;
}

/** Title and artist. */
export function NameFields({ form, problems, onChange }: Props) {
  return (
    <>
      <Field label="Title" value={form.title} problem={problems.title} onChangeText={(title) => onChange({ title })} />
      <Field label="Artist" value={form.artist} onChangeText={(artist) => onChange({ artist })} />
    </>
  );
}

export function MusicFields({ form, problems, onChange, keyHelp }: Props & { keyHelp?: string }) {
  const styles = useStyles();
  const { chordNaming } = useSettings().settings;
  return (
    <>
      <View style={styles.columns}>
        <View style={styles.column}>
          <Field
            label="Key"
            placeholder={chordNaming === 'english' ? 'Am' : 'Hm'}
            value={form.key}
            problem={problems.key}
            help={keyHelp}
            autoCorrect={false}
            onChangeText={(key) => onChange({ key })}
          />
        </View>
        <View style={styles.column}>
          <Field label="BPM" placeholder="84" value={form.bpm} problem={problems.bpm} inputMode="decimal" onChangeText={(bpm) => onChange({ bpm })} />
        </View>
        <View style={styles.column}>
          <Field
            label="Time signature"
            value={form.timeSignature}
            problem={problems.timeSignature}
            onChangeText={(timeSignature) => onChange({ timeSignature })}
          />
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>Capo</Text>
        <View style={styles.stepper}>
          <Button label="−" hint="Lower capo" disabled={form.capo === 0} onPress={() => onChange({ capo: form.capo - 1 })} />
          <Text style={styles.value}>{form.capo === 0 ? 'None' : `Fret ${form.capo}`}</Text>
          <Button label="+" hint="Higher capo" disabled={form.capo === 11} onPress={() => onChange({ capo: form.capo + 1 })} />
        </View>
      </View>
      <Field
        label="Links"
        help="One per line. ChordFlow only stores them and never downloads anything."
        value={form.links}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={(links) => onChange({ links })}
      />
      <Field label="Notes" value={form.notes} multiline onChangeText={(notes) => onChange({ notes })} />
    </>
  );
}

const useStyles = themed((c) => ({
  // Side by side, or below each other when large text needs the width.
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 16, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chosen: { borderColor: c.accentText, backgroundColor: c.surfaceRaised },
  cardName: { color: c.text, fontSize: 17, fontWeight: '700' },
  about: { color: c.textSecondary, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  column: { flexGrow: 1, flexBasis: 100 },
  group: { gap: 6 },
  label: { color: c.text, fontSize: 16, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { color: c.text, fontSize: 17, minWidth: 72, textAlign: 'center' },
}));
