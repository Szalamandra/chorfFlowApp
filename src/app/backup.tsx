import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pickFile, sendFile } from '@/backup/files';
import { readBackup, type Backup, type DamagedSong } from '@/backup/format';
import { loadOwnSongs, missingSongs } from '@/backup/library-songs';
import type { RestoreMode, RestorePlan } from '@/backup/plan-restore';
import { Button } from '@/components/button';
import { Note } from '@/components/note';
import { Problem } from '@/components/problem';
import { Sheet } from '@/components/sheet';
import { messageOf } from '@/problem';
import { useSettings } from '@/settings/settings-context';
import { getStorage } from '@/storage/expo-database';
import { useLoaded } from '@/storage/use-loaded';
import { themed } from '@/theme';

type State = {
  songs: number;
  lastExportAt: string | null;
  snapshot: { createdAt: string; songs: number } | null;
  /** Songs that come with the app and aren't in the library. */
  own: Backup | null;
};
async function loadState(): Promise<State> {
  const { songs, backups } = await getStorage();
  const list = await songs.list();
  const { lastExportAt } = await backups.exportState();
  return { songs: list.length, lastExportAt, snapshot: await backups.lastSnapshot(), own: missingSongs(loadOwnSongs(), list) };
}

type Chosen = { backup: Backup; damaged: DamagedSong[]; merge: RestorePlan; replace: RestorePlan };
type Question = 'replace' | 'undo' | null;

const songCount = (n: number) => (n === 1 ? '1 song' : `${n} songs`);
const when = (date: string) => new Date(date).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const sentence = (parts: (string | false)[]) => parts.filter(Boolean).join(', ').replace(/, (?=[^,]*$)/, ' and ');

function fileName(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `chordflow-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;
}

function describe(plan: RestorePlan, mode: RestoreMode): string {
  const count = (reason: string) => plan.write.filter((write) => write.reason === reason).length;
  const [added, copies, replaced, kept] = [count('added'), count('copy'), count('replaced'), count('kept')];
  const text = sentence([
    added > 0 && `adds ${songCount(added)}`,
    copies > 0 && `adds ${songCount(copies)} as a second version`,
    replaced > 0 && `changes ${songCount(replaced)} back to the file's version`,
    plan.remove.length > 0 && `deletes ${songCount(plan.remove.length)} that ${plan.remove.length === 1 ? 'is' : 'are'} not in the file`,
    plan.skipped + kept > 0 && `keeps ${songCount(plan.skipped + kept)} that ${plan.skipped + kept === 1 ? 'is' : 'are'} already here`,
  ]);
  return `${mode === 'merge' ? 'Merge' : 'Replace'} ${text || 'changes nothing'}.`;
}

export default function BackupScreen() {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { reload, update } = useSettings();
  const { data: state, problem: unread, reload: refresh } = useLoaded(loadState);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [question, setQuestion] = useState<Question>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ kind: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  const run = (work: () => Promise<typeof report>) => {
    setBusy(true);
    setQuestion(null);
    setReport(null);
    work()
      .then(async (done) => {
        await refresh();
        setReport(done);
      })
      .catch((error: unknown) => setReport({ kind: 'danger', text: messageOf(error) }))
      .finally(() => setBusy(false));
  };

  const exportAll = () =>
    run(async () => {
      const { text, createdAt, songs, unreadable } = await (await getStorage()).backups.create();
      await sendFile(fileName(), text);
      await update({ lastExportAt: createdAt });
      if (unreadable.length > 0)
        return { kind: 'warning', text: `${songCount(songs)} exported. Left out, because the app can't read them: ${unreadable.join(', ')}. They are still stored here.` };
      return { kind: 'success', text: `${songCount(songs)} exported. Check that the file is where you want it: ChordFlow can't see whether it was kept.` };
    });

  const choose = () =>
    run(async () => {
      const file = await pickFile();
      if (!file) return null;
      setChosen(null);
      const read = readBackup(await file.text());
      if (read.status === 'newer') return { kind: 'danger', text: 'This backup was made by a newer version of ChordFlow. Update the app, then try again. Nothing was changed.' };
      if (read.status === 'invalid') return { kind: 'danger', text: `${read.problem} Nothing was changed.` };
      const { backups } = await getStorage();
      const { backup, damaged } = read;
      setChosen({ backup, damaged, merge: await backups.preview(backup, 'merge'), replace: await backups.preview(backup, 'replace') });
      return null;
    });

  const restore = (mode: RestoreMode) =>
    run(async () => {
      if (!chosen) return null;
      await (await getStorage()).backups.restore(chosen.backup, mode);
      await reload();
      setChosen(null);
      return { kind: 'success', text: 'Restored. If this is not what you wanted, use "Undo last restore" below.' };
    });

  const addOwn = () =>
    run(async () => {
      if (!state?.own) return null;
      await (await getStorage()).backups.restore(state.own, 'merge');
      setChosen(null);
      return { kind: 'success', text: `${songCount(state.own.songs.length)} added.` };
    });

  const undo = () =>
    run(async () => {
      await (await getStorage()).backups.undoRestore();
      await reload();
      setChosen(null);
      return { kind: 'success', text: 'The last restore was undone.' };
    });

  const emptyLibrary = state?.songs === 0;

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingBottom: 48 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Stack.Screen options={{ title: 'Backup' }} />
      {report && <Note kind={report.kind}>{report.text}</Note>}
      {unread && <Problem text={`This page could not be loaded. Details: ${unread}`} retry={refresh} />}

      <View style={styles.group}>
        <Text style={styles.heading}>Back up</Text>
        <Note>
          {emptyLibrary
            ? 'There are no songs to back up yet.'
            : `One file with ${state ? songCount(state.songs) : 'all songs'} and your settings. Keep it outside this phone, for example in your mail or on a computer.`}
        </Note>
        <Note>Recordings of songs are not in the file. The chords and the times that were found in them are.</Note>
        {state && <Note>{state.lastExportAt ? `Last export: ${when(state.lastExportAt)}` : 'Never exported.'}</Note>}
        <Button label="Export backup" kind="main" disabled={busy || !state || emptyLibrary} onPress={exportAll} />
      </View>

      <View style={styles.group}>
        <Text style={styles.heading}>Restore</Text>
        <Note>Choose a backup file. You see what is in it before anything changes.</Note>
        <Button label="Choose file" disabled={busy} onPress={choose} />
        {chosen && (
          <View style={styles.file}>
            <Text style={styles.heading}>{`${songCount(chosen.backup.songs.length)}, saved ${when(chosen.backup.createdAt)}`}</Text>
            <Text style={styles.titles} numberOfLines={6}>{chosen.backup.songs.map(({ song }) => song.meta.title).join('\n')}</Text>
            {chosen.damaged.length > 0 && (
              <Note kind="warning">
                {`Damaged in the file, and skipped: ${chosen.damaged.map(({ title }) => title).join(', ')}. Replace is not offered, so no song here gets lost.`}
              </Note>
            )}
            {emptyLibrary && chosen.damaged.length === 0 ? (
              <Button label="Restore all songs and settings" kind="main" disabled={busy} onPress={() => restore('replace')} />
            ) : (
              <>
                <Note>{describe(chosen.merge, 'merge')}</Note>
                <Button label="Merge" kind="main" disabled={busy} onPress={() => restore('merge')} />
                {chosen.damaged.length === 0 && (
                  <>
                    <Note>{`${describe(chosen.replace, 'replace')} It also takes the settings from the file.`}</Note>
                    <Button label="Replace" kind="danger" disabled={busy} onPress={() => setQuestion('replace')} />
                  </>
                )}
              </>
            )}
          </View>
        )}
      </View>

      {state?.own && (
        <View style={styles.group}>
          <Text style={styles.heading}>Your own songs</Text>
          <Note>{`${songCount(state.own.songs.length)} from your collection ${state.own.songs.length === 1 ? "isn't" : "aren't"} in the library. The songs that are already here stay as they are.`}</Note>
          <Button label={state.own.songs.length === 1 ? 'Add my song' : `Add my ${songCount(state.own.songs.length)}`} disabled={busy} onPress={addOwn} />
        </View>
      )}

      {state?.snapshot && (
        <View style={styles.group}>
          <Text style={styles.heading}>Undo</Text>
          <Note>{`ChordFlow kept a copy from ${when(state.snapshot.createdAt)}, with ${songCount(state.snapshot.songs)}.`}</Note>
          <Button label="Undo last restore" disabled={busy} onPress={() => setQuestion('undo')} />
        </View>
      )}

      {question === 'replace' && chosen && (
        <Sheet title="Replace the whole library?" message={`${describe(chosen.replace, 'replace')} A copy of the library is kept first, so you can undo this.`} onClose={() => setQuestion(null)}>
          <Button label="Replace library" kind="danger" onPress={() => restore('replace')} />
          <Button label="Cancel" onPress={() => setQuestion(null)} />
        </Sheet>
      )}
      {question === 'undo' && (
        <Sheet title="Undo the last restore?" message="Songs and settings go back to how they were before it. Changes made since then are undone too." onClose={() => setQuestion(null)}>
          <Button label="Put back the copy" kind="danger" onPress={undo} />
          <Button label="Cancel" onPress={() => setQuestion(null)} />
        </Sheet>
      )}
    </ScrollView>
  );
}

const useStyles = themed((c) => ({
  page: { paddingTop: 16, gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  group: { gap: 10, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  heading: { color: c.text, fontSize: 17, fontWeight: '700' },
  file: { gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border },
  titles: { color: c.text, fontSize: 16, lineHeight: 24 },
}));
