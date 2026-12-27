import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from 'zustand';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ChoiceRow } from '@/components/choice-row';
import { BarStrip, type BarAction } from '@/components/editor/bar-strip';
import { EditorHeader } from '@/components/editor/editor-header';
import { FretPad } from '@/components/editor/fret-pad';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import { StepGrid, type GridBar, type GridPlace, type StepGridHandle } from '@/components/step-grid';
import { durationName, stepDuration, stepTicks, type StepSize } from '@/music/steps';
import { tabMarks } from '@/music/tab-marks';
import { stringNames, TUNINGS, tuningName, tuningNotes } from '@/music/tunings';
import { useSettings } from '@/settings/settings-context';
import * as edit from '@/song/edit-tab';
import { ticksPerMeasure, type SongDoc, type TabBlock } from '@/song/schema';
import { openSong } from '@/storage/editor';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

export default function TabScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { id, tab: tabId } = useLocalSearchParams<{ id: string; tab: string }>();
  const { state, song } = useOpenSong(id);
  const tab = song && edit.findTab(song, tabId);
  const done = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/edit/[id]', params: { id } }));
  return (
    <>
      <EditorHeader title="Guitar tab" onDone={done} />
      {song && tab ? (
        <TabEditor song={song} tab={tab} />
      ) : (
        <View style={styles.message}>
          {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
          {/* Undo can take away the whole tab. */}
          {song && !tab && <Note>This tab is not in the song any more. Redo brings it back if you have just undone it.</Note>}
        </View>
      )}
    </>
  );
}

function TabEditor({ song, tab }: { song: SongDoc; tab: TabBlock }) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const { chordNaming: naming } = useSettings().settings;
  const problem = useStore(openSong.store, (state) => state.problem);
  const grid = useRef<StepGridHandle>(null);
  const [step, setStep] = useState<StepSize>(8);
  /** For the next new note. */
  const [length, setLength] = useState(stepTicks(8));
  const [chosen, setChosen] = useState<GridPlace | null>(null);
  const [tuning, setTuning] = useState(false);

  const names = useMemo(() => stringNames(tab.tuning, naming), [tab.tuning, naming]);
  const bars = useMemo(() => gridBars(tab, names), [tab, names]);
  const { beats } = tab.timeSignature;
  const barLength = ticksPerMeasure(tab.timeSignature);

  // Undo can take away the bar of the chosen place.
  const barIndex = tab.measures.findIndex(({ id }) => id === chosen?.barId);
  const place: edit.TabPlace | null = chosen && barIndex >= 0 ? { barId: chosen.barId, tick: chosen.tick, string: chosen.row + 1 } : null;
  const note = place && edit.noteAt(tab, place);
  const change = (edited: (song: SongDoc) => SongDoc) => openSong.change(edited);

  const onFret = (fret: number) => place && change((current) => edit.putNote(current, tab.id, place, fret, length, randomUUID));
  const onLength = (direction: -1 | 1) => {
    if (!note) return setLength(stepDuration(length, step, direction));
    let next = note.durationTicks;
    change((current) => {
      const changed = edit.stepNote(current, tab.id, note.id, step, direction);
      next = edit.findNote(changed, tab.id, note.id)?.durationTicks ?? next;
      return changed;
    });
    setLength(next);
  };
  const chooseBar = (barId: string, index: number) => {
    setChosen({ barId, row: chosen?.row ?? 0, tick: 0 });
    grid.current?.showBar(index);
  };
  /** Adds a bar after another one, or at the end, and goes there. */
  const addBar = (afterId: string | null, copy: boolean) => {
    const barId = randomUUID();
    let first = true;
    const newId = () => {
      if (!first) return randomUUID();
      first = false;
      return barId;
    };
    change((current) => (copy && afterId ? edit.copyBar(current, tab.id, afterId, newId) : edit.addBar(current, tab.id, afterId, newId)));
    chooseBar(barId, afterId ? barIndex + 1 : tab.measures.length);
  };
  const onBar = (action: BarAction, barId: string) => {
    if (action === 'copy') return addBar(barId, true);
    if (action === 'add') return addBar(barId, false);
    if (action === 'clear') return change((current) => edit.clearBar(current, tab.id, barId));
    const neighbour = tab.measures[barIndex + 1] ?? tab.measures[barIndex - 1];
    change((current) => edit.deleteBar(current, tab.id, barId));
    if (neighbour) setChosen({ barId: neighbour.id, row: chosen?.row ?? 0, tick: 0 });
  };
  const onTap = useCallback((next: GridPlace) => setChosen(next), []);

  const joinable = note ? edit.canLink(tab, note) : false;
  const mark = note && tabMarks(tab).get(note.id);

  const steps = (
    <View style={styles.row}>
      <ChoiceRow
        label="Step"
        hideLabel
        value={step}
        onChange={setStep}
        options={[
          { value: 4, label: '1/4' },
          { value: 8, label: '1/8' },
          { value: 16, label: '1/16' },
        ]}
      />
      <Button small label={tuningName(tab.tuning, naming)} hint={`Tuning: ${tuningName(tab.tuning, naming)}`} onPress={() => setTuning(true)} />
    </View>
  );
  const strip = (
    <BarStrip
      bars={tab.measures.map(({ id, notes }) => ({ id, empty: notes.length === 0 }))}
      chosenId={place?.barId ?? null}
      onChoose={(barId) => chooseBar(barId, tab.measures.findIndex(({ id }) => id === barId))}
      onAdd={() => addBar(null, false)}
      onAction={onBar}
    />
  );

  return (
    <View style={[styles.page, { paddingLeft: left, paddingRight: right }, aside && styles.pageAside]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.main}>
        {problem && <Note kind="danger">{problem}</Note>}
        {!aside && <View style={styles.inset}>{steps}</View>}
        <StepGrid ref={grid} rows={names} bars={bars} barLength={barLength} beats={beats} step={step} chosen={place && chosen} onTap={onTap} />
        {!aside && <View style={styles.inset}>{strip}</View>}
      </ScrollView>

      <View style={[styles.tools, aside ? styles.toolsAside : { paddingBottom: 10 + bottom }]}>
        {aside && steps}
        {aside && strip}
        <Text style={styles.place}>
          {place ? `Bar ${barIndex + 1}, ${beatName(place.tick / (barLength / beats))}, string ${names[place.string - 1]}` : 'Tap a place on the strings, then a number.'}
        </Text>
        <View style={styles.buttons}>
          <Chip label="−" hint="Shorter" disabled={note ? note.durationTicks <= stepTicks(step) : length <= stepTicks(step)} onPress={() => onLength(-1)} />
          <Text style={styles.length} accessibilityLabel={`Length ${durationName(note?.durationTicks ?? length)}`}>{durationName(note?.durationTicks ?? length)}</Text>
          <Chip label="+" hint="Longer" disabled={note ? edit.stepNote(song, tab.id, note.id, step, 1) === song : length >= barLength} onPress={() => onLength(1)} />
          <View style={styles.space} />
          <Chip
            label={mark === 'h' || mark === 'p' ? mark : 'h/p'}
            hint="Hammer-on or pull-off"
            chosen={mark === 'h' || mark === 'p'}
            disabled={!joinable}
            onPress={() => note && change((current) => edit.toggleLink(current, tab.id, note.id, 'slur'))}
          />
          <Chip
            label={mark === '\\' ? '\\' : '/'}
            hint="Slide"
            chosen={mark === '/' || mark === '\\'}
            disabled={!joinable}
            onPress={() => note && change((current) => edit.toggleLink(current, tab.id, note.id, 'slide'))}
          />
          <Chip label="Delete" hint="Delete this note" disabled={!note} onPress={() => note && change((current) => edit.deleteNote(current, tab.id, note.id))} />
        </View>
        <FretPad fret={note?.fret ?? null} disabled={!place} onFret={onFret} />
      </View>

      {tuning && (
        <Sheet title="Tuning" onClose={() => setTuning(false)}>
          <Note>The fret numbers stay the same.</Note>
          {TUNINGS.map(({ name, strings }) => (
            <Button
              key={name}
              label={`${name}: ${tuningNotes(strings, naming)}`}
              onPress={() => {
                setTuning(false);
                change((current) => edit.setTuning(current, tab.id, strings));
              }}
            />
          ))}
        </Sheet>
      )}
    </View>
  );
}

const PARTS: Record<number, string> = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };
/** Counts from 0, so 1.5 is halfway between beat 2 and beat 3. */
const beatName = (beat: number) => {
  const part = PARTS[beat % 1];
  return part === undefined ? `after beat ${Math.floor(beat) + 1}` : `beat ${Math.floor(beat) + 1}${part}`;
};

function gridBars(tab: TabBlock, names: readonly string[]): GridBar[] {
  const marks = tabMarks(tab);
  return tab.measures.map(({ id, notes }) => ({
    id,
    notes: notes.map((note) => ({
      id: note.id,
      row: note.string - 1,
      tick: note.tick,
      durationTicks: note.durationTicks,
      text: String(note.fret),
      mark: marks.get(note.id),
      label: `String ${names[note.string - 1]}, fret ${note.fret}`,
    })),
  }));
}

const useStyles = themed((c) => ({
  message: { padding: 16 },
  page: { flex: 1 },
  pageAside: { flexDirection: 'row' },
  scroll: { flex: 1 },
  main: { gap: 10, paddingBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inset: { paddingHorizontal: 16 },
  tools: { gap: 8, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  toolsAside: { width: 372, borderTopWidth: 0, borderLeftWidth: 1, borderLeftColor: c.border, justifyContent: 'center' },
  place: { color: c.textSecondary, fontSize: 14 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  length: { color: c.text, fontSize: 17, fontWeight: '600', minWidth: 44, textAlign: 'center' },
  space: { flex: 1 },
}));
