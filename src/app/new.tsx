import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { MusicFields, NameFields } from '@/components/details-fields';
import { FormPage } from '@/components/form-page';
import { PastedText, readPasted, type Pasted } from '@/components/pasted-text';
import { DEFAULT_VIEW } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { createSong, EMPTY_FORM, readDetails, type DetailsProblems } from '@/song/details';
import { getStorage } from '@/storage/expo-database';

export default function NewSongScreen() {
  const router = useRouter();
  const { chordNaming } = useSettings().settings;
  const [form, setForm] = useState(EMPTY_FORM);
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pasted, setPasted] = useState<Pasted>({ text: '', naming: chordNaming, roles: new Map() });
  const [savedId, setSavedId] = useState<string | null>(null);

  // Leaving waits until the page knows that everything is saved, so it doesn't ask about unsaved text.
  useEffect(() => {
    if (savedId) router.replace({ pathname: '/song/[id]', params: { id: savedId } });
  }, [savedId, router]);

  const unsaved = !savedId && (pasted.text.trim() !== '' || JSON.stringify(form) !== JSON.stringify(EMPTY_FORM));

  const save = () => {
    const read = readDetails(form, chordNaming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    const song = createSong(randomUUID(), read.details, readPasted(pasted, randomUUID).sections);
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
      <PastedText pasted={pasted} onChange={setPasted} />
      <MusicFields form={form} problems={problems} onChange={change} />
    </FormPage>
  );
}
