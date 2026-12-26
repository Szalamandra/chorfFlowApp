import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { MusicFields, NameFields } from '@/components/details-fields';
import { Field } from '@/components/field';
import { FormPage } from '@/components/form-page';
import { Note } from '@/components/note';
import { SongLine } from '@/components/song-line';
import { formatChord, type ChordNaming } from '@/music/chord';
import { DEFAULT_VIEW } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { createSong, EMPTY_FORM, readDetails, type DetailsProblems } from '@/song/details';
import { importText, moveRoles, usesHungarianNames, type LineRole, type SourceLine } from '@/song/import-text';
import { getStorage } from '@/storage/expo-database';
import { themed } from '@/theme';

export default function NewSongScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { chordNaming } = useSettings().settings;
  const [form, setForm] = useState(EMPTY_FORM);
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [naming, setNaming] = useState<ChordNaming>(chordNaming);
  const [roles, setRoles] = useState<ReadonlyMap<number, LineRole>>(new Map());
  const [savedId, setSavedId] = useState<string | null>(null);

  // Leaving waits until the page knows that everything is saved, so it doesn't ask about unsaved text.
  useEffect(() => {
    if (savedId) router.replace({ pathname: '/song/[id]', params: { id: savedId } });
  }, [savedId, router]);

  const unsaved = !savedId && (text.trim() !== '' || JSON.stringify(form) !== JSON.stringify(EMPTY_FORM));

  const save = () => {
    const read = readDetails(form, chordNaming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    const song = createSong(randomUUID(), read.details, importText(text, { naming, roles, newId: randomUUID }).sections);
    getStorage()
      .then(({ songs }) => songs.add(song, DEFAULT_VIEW))
      .then(() => setSavedId(song.id))
      .catch((error: unknown) => setFailure(`Not saved: ${error instanceof Error ? error.message : String(error)}`));
  };
  const change = (changes: Partial<typeof form>) => {
    setForm({ ...form, ...changes });
    setProblems({});
    setFailure(null);
  };

  return (
    <FormPage save="Save song" onSave={save} problem={failure} unsaved={unsaved}>
      <Stack.Screen options={{ title: 'New song' }} />
      <NameFields form={form} problems={problems} onChange={change} />
      <Field
        label="Lyrics and chords"
        help="Type or paste the words, with chords above them or inside them like [Am]. A blank line starts a new section."
        value={text}
        multiline
        autoCorrect={false}
        style={styles.paste}
        onChangeText={(next) => {
          setRoles(moveRoles(text, next, roles));
          setText(next);
        }}
      />
      {text.trim() !== '' && (
        <PastedSong
          text={text}
          naming={naming}
          roles={roles}
          onNaming={setNaming}
          onSwitch={({ line, role }) => {
            const next = new Map(roles);
            if (!next.delete(line)) next.set(line, role === 'words' ? 'chords' : 'words');
            setRoles(next);
          }}
        />
      )}
      <MusicFields form={form} problems={problems} onChange={change} />
    </FormPage>
  );
}

type PastedProps = {
  text: string;
  naming: ChordNaming;
  roles: ReadonlyMap<number, LineRole>;
  onNaming: (naming: ChordNaming) => void;
  onSwitch: (source: SourceLine) => void;
};

/** Shows how the text will be saved, and lets a line be switched when it was read wrongly. */
function PastedSong({ text, naming, roles, onNaming, onSwitch }: PastedProps) {
  const styles = useStyles();
  let id = 0;
  const { sections, sources } = importText(text, { naming, roles, newId: () => String(++id) });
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
                    <SongLine text={block.text} chords={block.chords.map((c) => ({ at: c.at, name: formatChord(c.chord, naming) }))} fontSize={17} />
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
