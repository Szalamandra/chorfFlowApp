import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pickFile } from '@/backup/files';
import { Button } from '@/components/button';
import { ChoiceRow } from '@/components/choice-row';
import { NameFields } from '@/components/details-fields';
import { FormPage } from '@/components/form-page';
import { NotationRows } from '@/components/notation-rows';
import { Note } from '@/components/note';
import { SongWaiting } from '@/components/problem';
import { SwitchRow } from '@/components/setting-rows';
import { SongView } from '@/components/song-view';
import { MOST_BYTES, openMusicFile, TOO_LARGE, type MusicFile } from '@/import/open-file';
import { count, FileProblem, suggestHands, toSections, type Choices, type PartChoice, type Rounding } from '@/import/score';
import { addImported, detailsFrom, firstBars } from '@/import/to-song';
import { messageOf, notSaved } from '@/problem';
import { DEFAULT_VIEW, type SongViewPrefs } from '@/settings/prefs';
import { useSettings } from '@/settings/settings-context';
import { createSong, EMPTY_FORM, readDetails, type DetailsForm, type DetailsProblems } from '@/song/details';
import type { Section, SongDoc } from '@/song/schema';
import { openSong, showInstrument } from '@/storage/editor';
import { getStorage } from '@/storage/expo-database';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

/** Enough to see whether the hands and the rhythm are right. */
const PREVIEW_BARS = 8;

const SHORTEST: { value: Rounding['shortest']; label: string }[] = [
  { value: 8, label: '1/8' },
  { value: 16, label: '1/16' },
  { value: 32, label: '1/32' },
];

const HANDS: { value: PartChoice; label: string }[] = [
  { value: 'R', label: 'Right hand' },
  { value: 'L', label: 'Left hand' },
  { value: 'split', label: 'Split' },
  { value: 'out', label: 'Leave out' },
];

type Chosen = { file: MusicFile; name: string; /** Differs for each choice, also when a file is chosen twice. */ turn: string };

/** Makes a song out of a music file, or adds it to the song in the address. */
export default function ImportScreen() {
  const { song, below } = useLocalSearchParams<{ song?: string; below?: string }>();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setProblem(null);
    try {
      const picked = await pickFile();
      if (!picked) return;
      if (picked.size > MOST_BYTES) throw new FileProblem(TOO_LARGE);
      setBusy(true);
      const bytes = await picked.bytes();
      // Lets the page say what it does before the work begins.
      await new Promise((done) => setTimeout(done, 50));
      const file = openMusicFile(bytes);
      // Some problems, such as too many bars, only show here.
      file.score(file.rounding);
      setChosen({ file, name: picked.name, turn: randomUUID() });
    } catch (error) {
      const why = error instanceof FileProblem ? error.message : `The file could not be read. Details: ${messageOf(error)}`;
      setProblem(`${why} Nothing was changed.`);
    } finally {
      setBusy(false);
    }
  };
  const button = <Button label={busy ? 'Reading the file' : chosen ? 'Choose another file' : 'Choose file'} disabled={busy} onPress={() => void choose()} />;

  const parts = chosen && { ...chosen, problem, button };
  return (
    <>
      <Stack.Screen options={{ title: 'Open a music file' }} />
      {!parts && <Start problem={problem}>{button}</Start>}
      {/* Another file starts from the beginning. */}
      {parts && song && <AddToSong key={parts.turn} id={song} below={below ?? null} {...parts} />}
      {parts && !song && <NewSong key={parts.turn} {...parts} />}
    </>
  );
}

function Start({ problem, children }: { problem: string | null; children: ReactNode }) {
  const { bottom, left, right } = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: 16, paddingTop: 16, paddingBottom: 16 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }}>
      <Note>Piano notes from MusicXML (.musicxml, .xml, .mxl) or MIDI (.mid). MusicXML gives better results, because it has the written rhythm. MuseScore and most other notation apps can export it. The file is read on this phone, and you see the notes before anything is saved.</Note>
      {children}
      {problem && <Note kind="danger">{problem}</Note>}
    </ScrollView>
  );
}

type FileProps = Chosen & { problem: string | null; button: ReactNode };

/** What was chosen for a file, and the notes that come out of it. */
function useImport({ file }: Chosen) {
  const [rounding, setRounding] = useState<Rounding | null>(file.rounding);
  const score = useMemo(() => file.score(rounding), [file, rounding]);
  const [choices, setChoices] = useState<Choices>(() => suggestHands(score.parts));
  const made = useMemo(() => toSections(score, choices, randomUUID), [score, choices]);
  const nothing = Object.values(choices).every((choice) => choice === 'out') ? 'Choose a hand for at least one part.' : null;
  return { score, rounding, setRounding, choices, setChoices, made, nothing };
}
type Import = ReturnType<typeof useImport>;

function NewSong({ problem, button, ...chosen }: FileProps) {
  const router = useRouter();
  const { chordNaming: naming } = useSettings().settings;
  const parts = useImport(chosen);
  const { score, made, nothing } = parts;
  const [form, setForm] = useState<DetailsForm>(() => detailsFrom(score, chosen.name, naming));
  const [problems, setProblems] = useState<DetailsProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [notation, setNotation] = useState(DEFAULT_VIEW.notation);
  const [saved, setSaved] = useState<string | null>(null);

  // Leaving waits until the page knows that everything is saved.
  useEffect(() => {
    if (saved) router.replace({ pathname: '/song/[id]', params: { id: saved } });
  }, [saved, router]);

  const view: SongViewPrefs = { ...DEFAULT_VIEW, instrument: 'piano', notation };
  const details = (from: DetailsForm) => {
    const read = readDetails(from, naming);
    return 'details' in read ? read.details : null;
  };
  // The preview needs only the key, so a missing title doesn't matter there.
  const meta = details({ ...form, title: form.title || '-' }) ?? details({ ...EMPTY_FORM, title: '-' });
  const save = () => {
    const read = readDetails(form, naming);
    if ('problems' in read) {
      setProblems(read.problems);
      setFailure(Object.values(read.problems)[0] ?? null);
      return;
    }
    if (nothing) return setFailure(nothing);
    const song = createSong(randomUUID(), read.details, made.sections);
    getStorage()
      .then(({ songs }) => songs.add(song, view))
      .then(() => setSaved(song.id))
      .catch((error: unknown) => setFailure(notSaved(error)));
  };

  return (
    <FormPage save="Save song" onSave={save} problem={failure ?? problem} unsaved={!saved}>
      {button}
      <NameFields
        form={form}
        problems={problems}
        onChange={(changes) => {
          setForm({ ...form, ...changes });
          setProblems({});
          setFailure(null);
        }}
      />
      <Note>{[form.key ? `Key ${form.key}` : 'No key', form.bpm ? `${form.bpm} BPM` : 'no BPM', form.timeSignature, count(score.bars.length, 'bar')].join(', ')}</Note>
      {meta && <Parts {...parts} notation={notation} setNotation={setNotation} preview={(sections) => createSong('preview', meta, sections)} view={view} />}
    </FormPage>
  );
}

function AddToSong({ id, ...props }: FileProps & { id: string; below: string | null }) {
  const { state, song } = useOpenSong(id);
  if (song && state.status === 'ok') return <Add song={song} songView={state.view} {...props} />;
  return <SongWaiting title="Add notes from a file" state={state} />;
}

function Add({ song, songView, below, problem, button, ...chosen }: FileProps & { song: SongDoc; songView: SongViewPrefs; below: string | null }) {
  const router = useRouter();
  const parts = useImport(chosen);
  const { score, made, nothing } = parts;
  const [notation, setNotation] = useState(songView.notation);
  const [failure, setFailure] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (!added) return;
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/edit/[id]', params: { id: song.id } });
  }, [added, song.id, router]);

  const add = () => {
    if (nothing) return setFailure(nothing);
    openSong.change((current) => addImported(current, below, made.sections, songView.transpose));
    showInstrument(song.id, 'piano', notation)
      .then(() => setAdded(true))
      .catch((error: unknown) => setFailure(`The notes are in the song, but how they are shown was not saved. Details: ${messageOf(error)}`));
  };
  const view: SongViewPrefs = { ...songView, instrument: 'piano', notation, layers: { ...songView.layers, piano: true } };

  return (
    <FormPage save="Add to the song" onSave={add} problem={failure ?? problem} unsaved={!added}>
      {button}
      <Note>{`${count(score.bars.length, 'bar')} for "${song.meta.title}". Its details stay as they are.`}</Note>
      <Parts {...parts} notation={notation} setNotation={setNotation} preview={(sections) => addImported({ ...song, sections: [] }, null, sections, songView.transpose)} view={view} />
    </FormPage>
  );
}

type PartsProps = Import & {
  notation: SongViewPrefs['notation'];
  setNotation: (notation: SongViewPrefs['notation']) => void;
  /** A song with these sections, as they would be stored. */
  preview: (sections: Section[]) => SongDoc;
  view: SongViewPrefs;
};

/** The hands, how the notes are shown, their beginning, and what was changed. */
function Parts({ score, rounding, setRounding, choices, setChoices, made, nothing, notation, setNotation, preview, view }: PartsProps) {
  const styles = useStyles();
  const { chordNaming: naming } = useSettings().settings;
  const changed = [...score.notes, ...made.notes];
  return (
    <>
      <View style={styles.group}>
        <Text style={styles.heading}>{score.parts.length === 1 ? 'Which hand' : 'Which hand plays what'}</Text>
        {score.parts.map(({ id, name, notes }) => (
          <ChoiceRow key={id} label={`${name} (${count(notes.length, 'note')})`} value={choices[id] ?? 'out'} onChange={(choice) => setChoices({ ...choices, [id]: choice })} options={HANDS} />
        ))}
        {Object.values(choices).includes('split') && <Note>Split: the right hand plays middle C and the notes above it, and the left hand those below.</Note>}
      </View>
      {rounding && (
        <View>
          <ChoiceRow label="Shortest note" value={rounding.shortest} onChange={(shortest) => setRounding({ ...rounding, shortest })} options={SHORTEST} />
          <View style={{ height: 12 }} />
          <SwitchRow label="Triplets" value={rounding.triplets} onChange={(triplets) => setRounding({ ...rounding, triplets })} />
        </View>
      )}
      {changed.length > 0 && (
        <View style={styles.few}>
          <Text style={styles.heading}>Different from the file</Text>
          {changed.map((text) => (
            <Note key={text}>{text}</Note>
          ))}
        </View>
      )}
      {!nothing && (
        <View style={styles.group}>
          <NotationRows value={notation} onChange={setNotation} />
          <Text style={styles.heading}>{score.bars.length > PREVIEW_BARS ? `The first ${PREVIEW_BARS} bars` : 'The notes'}</Text>
          <SongView hideTitle song={preview(firstBars(made.sections, PREVIEW_BARS))} view={{ ...view, layers: { ...view.layers, details: false } }} naming={naming} />
        </View>
      )}
    </>
  );
}

const useStyles = themed((c) => ({
  group: { gap: 14 },
  few: { gap: 6 },
  heading: { color: c.text, fontSize: 18, fontWeight: '700' },
}));
