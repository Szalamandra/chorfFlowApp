import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { KindField, MusicFields, NameFields } from '@/components/details-fields';
import { FormPage } from '@/components/form-page';
import { Note } from '@/components/note';
import { useSettings } from '@/settings/settings-context';
import { applyDetails, detailsForm, readDetails, type DetailsProblems } from '@/song/details';
import type { SongDoc } from '@/song/schema';
import { getStorage } from '@/storage/expo-database';
import { useSong } from '@/storage/use-song';

export default function DetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state] = useSong(id);
  if (state.status === 'ok') return <EditDetails song={state.song} />;
  return (
    <View style={{ padding: 20 }}>
      <Stack.Screen options={{ title: 'Song details' }} />
      {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
    </View>
  );
}

function EditDetails({ song }: { song: SongDoc }) {
  const router = useRouter();
  const { chordNaming } = useSettings().settings;
  const [start] = useState(() => detailsForm(song.meta, chordNaming));
  const [form, setForm] = useState(start);
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [saved, router]);

  const save = () => {
    const read = readDetails(form, chordNaming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    getStorage()
      .then(({ songs }) => songs.save(applyDetails(song, read.details)))
      .then(() => setSaved(true))
      .catch((error: unknown) => setFailure(`Not saved: ${error instanceof Error ? error.message : String(error)}`));
  };
  const change = (changes: Partial<typeof form>) => {
    setForm({ ...form, ...changes });
    setProblems({});
    setFailure(null);
  };
  const unsaved = !saved && JSON.stringify(form) !== JSON.stringify(start);

  return (
    <FormPage save="Save details" onSave={save} problem={failure} unsaved={unsaved}>
      <Stack.Screen options={{ title: 'Song details' }} />
      <NameFields form={form} problems={problems} onChange={change} />
      <KindField form={form} onChange={change} />
      <MusicFields form={form} problems={problems} onChange={change} keyHelp="A label only. The chords stay as they are." />
    </FormPage>
  );
}
