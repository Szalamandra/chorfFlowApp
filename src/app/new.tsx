import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { KindCards, MusicFields, NameFields } from '@/components/details-fields';
import { FormPage } from '@/components/form-page';
import { PastedText, readPasted, type Pasted } from '@/components/pasted-text';
import { DEFAULT_VIEW } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { createSong, EMPTY_FORM, readDetails, type DetailsProblems } from '@/song/details';
import { newTab } from '@/song/edit-tab';
import { getStorage } from '@/storage/expo-database';

export default function NewSongScreen() {
  const router = useRouter();
  const { chordNaming } = useSettings().settings;
  const [form, setForm] = useState(EMPTY_FORM);
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pasted, setPasted] = useState<Pasted>({ text: '', naming: chordNaming, roles: new Map() });
  const [saved, setSaved] = useState<{ id: string; tab: string | null } | null>(null);

  // Leaving waits until the page knows that everything is saved, so it doesn't ask about unsaved text.
  useEffect(() => {
    if (!saved) return;
    const { id, tab } = saved;
    router.replace({ pathname: '/song/[id]', params: { id } });
    if (tab) router.push({ pathname: '/tab/[id]', params: { id, tab } });
  }, [saved, router]);

  const unsaved = !saved && (pasted.text.trim() !== '' || JSON.stringify(form) !== JSON.stringify(EMPTY_FORM));

  const save = () => {
    const read = readDetails(form, chordNaming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    const tab = form.kind === 'instrumental' ? newTab(read.details.timeSignature, randomUUID) : null;
    const sections = readPasted(pasted, randomUUID).sections;
    const song = createSong(randomUUID(), read.details, tab ? [...sections, { id: randomUUID(), label: '', blocks: [tab] }] : sections);
    getStorage()
      .then(({ songs }) => songs.add(song, DEFAULT_VIEW))
      .then(() => setSaved({ id: song.id, tab: tab?.id ?? null }))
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
      <KindCards form={form} onChange={change} />
      <NameFields form={form} problems={problems} onChange={change} />
      {/* Text that was pasted before the choice stays, so it can't disappear unseen. */}
      {(form.kind === 'lyrics' || pasted.text.trim() !== '') && <PastedText pasted={pasted} onChange={setPasted} />}
      <MusicFields form={form} problems={problems} onChange={change} />
    </FormPage>
  );
}
