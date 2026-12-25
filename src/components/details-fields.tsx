import { Text, View } from 'react-native';

import { useSettings } from '@/settings/settings-context';
import type { DetailsForm, DetailsProblems } from '@/song/details';
import { themed } from '@/theme';

import { Button } from './button';
import { Field } from './field';

type Props = {
  form: DetailsForm;
  problems: DetailsProblems;
  onChange: (changes: Partial<DetailsForm>) => void;
};

/** Title and artist, shown first. */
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
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  column: { flexGrow: 1, flexBasis: 100 },
  group: { gap: 6 },
  label: { color: c.text, fontSize: 16, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { color: c.text, fontSize: 17, minWidth: 72, textAlign: 'center' },
}));
