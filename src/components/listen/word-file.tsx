import { useState } from 'react';
import { Text, View } from 'react-native';

import { chooseFile, deleteWordFile, findWordFile, openWordFile } from '@/listen/files';
import { WORD_FILE_NAME } from '@/listen/word-model';
import { messageOf } from '@/problem';
import { themed } from '@/theme';

import { Button } from '../button';
import { Note } from '../note';

type Props = {
  /** Where the file is, or null as long as it wasn't opened. */
  file: string | null;
  onChange: (file: string | null) => void;
  /** It is being copied or deleted. */
  busy: boolean;
  onBusy: (busy: boolean) => void;
};

/** The extra file that lets the app find the words in a recording. */
export function WordFile({ file, onChange, busy, onBusy }: Props) {
  const styles = useStyles();
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    onBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      onBusy(false);
    }
  };
  const open = () =>
    run(async () => {
      const picked = await chooseFile();
      if (!picked) return;
      if (!(await openWordFile(picked))) return setProblem(`This isn’t the file for the words. It is called ${WORD_FILE_NAME}.`);
      onChange(await findWordFile());
    });
  const remove = () => run(() => deleteWordFile().then(() => onChange(null)));

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>The file for the words</Text>
      <Note>
        {file
          ? 'The app can find your words in a recording. The file takes 367 MB.'
          : `With it, the app finds by itself when each line is sung, in Hungarian and in English. Copy ${WORD_FILE_NAME} to your phone and open it here once. Without it, you tap each line while the recording plays.`}
      </Note>
      {problem && <Note kind="danger">{problem}</Note>}
      {file ? <Button label="Delete the file" disabled={busy} onPress={() => void remove()} /> : <Button label={busy ? 'Copying the file' : 'Open the file for the words'} disabled={busy} onPress={() => void open()} />}
    </View>
  );
}

const useStyles = themed((c) => ({
  card: { gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  heading: { color: c.text, fontSize: 18, fontWeight: '700' },
}));
