import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { ChoiceRow } from '@/components/choice-row';
import { Button } from '@/components/button';
import { KindCards, MusicFields, NameFields } from '@/components/details-fields';
import { blockPage } from '@/components/editor/blocks';
import { FormPage } from '@/components/form-page';
import { PastedText, readPasted, type Pasted } from '@/components/pasted-text';
import { notSaved } from '@/problem';
import { DEFAULT_VIEW } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { createSong, EMPTY_FORM, readDetails, type DetailsProblems } from '@/song/details';
import type { BarBlock } from '@/song/edit-bars';
import { newChart } from '@/song/edit-chart';
import { newPiano } from '@/song/edit-piano';
import { newTab } from '@/song/edit-tab';
import { getStorage } from '@/storage/expo-database';

export default function NewSongScreen() {
  const router = useRouter();
  const { chordNaming } = useSettings().settings;
  const [form, setForm] = useState(EMPTY_FORM);
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pasted, setPasted] = useState<Pasted>({ text: '', naming: chordNaming, roles: new Map() });
  /** What an instrumental begins with. */
  const [start, setStart] = useState<BarBlock['type']>('tab');
  const [saved, setSaved] = useState<{ id: string; block: string | null } | null>(null);

  // Leaving waits until the page knows that everything is saved, so it doesn't ask about unsaved text.
  useEffect(() => {
    if (!saved) return;
    const { id, block } = saved;
    router.replace({ pathname: '/song/[id]', params: { id } });
    if (block) router.push(blockPage(id, start, block));
  }, [saved, start, router]);

  const unsaved = !saved && (pasted.text.trim() !== '' || JSON.stringify(form) !== JSON.stringify(EMPTY_FORM));

  const save = () => {
    const read = readDetails(form, chordNaming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    const block = form.kind === 'instrumental' ? { tab: newTab, piano: newPiano, chart: newChart }[start](read.details.timeSignature, randomUUID) : null;
    const sections = readPasted(pasted, randomUUID).sections;
    const song = createSong(randomUUID(), read.details, block ? [...sections, { id: randomUUID(), label: '', blocks: [block] }] : sections);
    getStorage()
      .then(({ songs }) => songs.add(song, block?.type === 'piano' ? { ...DEFAULT_VIEW, instrument: 'piano' } : DEFAULT_VIEW))
      .then(() => setSaved({ id: song.id, block: block?.id ?? null }))
      .catch((error: unknown) => setFailure(notSaved(error)));
  };
  const change = (changes: Partial<typeof form>) => {
    setForm({ ...form, ...changes });
    setProblems({});
    setFailure(null);
  };

  return (
    <FormPage save="Save song" onSave={save} problem={failure} unsaved={unsaved}>
      <Stack.Screen options={{ title: 'New song' }} />
      <Button label="Open a music file" onPress={() => router.replace('/import')} />
      <KindCards form={form} onChange={change} />
      {form.kind === 'instrumental' && (
        <ChoiceRow
          label="Start with"
          value={start}
          onChange={setStart}
          options={[
            { value: 'tab', label: 'Guitar tab' },
            { value: 'piano', label: 'Piano notes' },
            { value: 'chart', label: 'Chord chart' },
          ]}
        />
      )}
      <NameFields form={form} problems={problems} onChange={change} />
      {/* Text that was pasted before the choice stays, so it can't disappear unseen. */}
      {(form.kind === 'lyrics' || pasted.text.trim() !== '') && <PastedText pasted={pasted} onChange={setPasted} />}
      <MusicFields form={form} problems={problems} onChange={change} />
    </FormPage>
  );
}
