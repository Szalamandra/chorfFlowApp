import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { BarsEditor, BlockPage, LengthButtons, placeName, PlaceText } from '@/components/editor/bars-editor';
import { FretPad } from '@/components/editor/fret-pad';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import type { GridBar, GridTap } from '@/components/step-grid';
import { stepDuration, stepTicks, tappedTick, type StepSize } from '@/music/steps';
import { tabMarks } from '@/music/tab-marks';
import { stringNames, TUNINGS, tuningName, tuningNotes } from '@/music/tunings';
import { useSettings } from '@/settings/settings-context';
import * as edit from '@/song/edit-tab';
import { ticksPerMeasure, type SongDoc, type TabBlock } from '@/song/schema';
import { openSong } from '@/storage/editor';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

export default function TabScreen() {
  const { id, tab: tabId } = useLocalSearchParams<{ id: string; tab: string }>();
  const { state, song } = useOpenSong(id);
  const tab = song && edit.findTab(song, tabId);
  return (
    <BlockPage title="Guitar tab" songId={id} state={state} gone={song && !tab ? 'This tab is not in the song any more. Redo brings it back if you have just undone it.' : null}>
      {song && tab && <TabEditor song={song} tab={tab} />}
    </BlockPage>
  );
}

function TabEditor({ song, tab }: { song: SongDoc; tab: TabBlock }) {
  const styles = useStyles();
  const { chordNaming: naming } = useSettings().settings;
  const [step, setStep] = useState<StepSize>(8);
  /** For the next new note. */
  const [length, setLength] = useState(stepTicks(8));
  const [chosen, setChosen] = useState<edit.TabPlace | null>(null);
  const [tuning, setTuning] = useState(false);

  const names = useMemo(() => stringNames(tab.tuning, naming), [tab.tuning, naming]);
  const rows = useMemo(() => names.map((name) => ({ name })), [names]);
  const bars = useMemo(() => gridBars(tab, names), [tab, names]);
  const barLength = ticksPerMeasure(tab.timeSignature);

  // Undo can take away the bar of the chosen place.
  const place = tab.measures.some(({ id }) => id === chosen?.barId) ? chosen : null;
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
  const onTap = useCallback(
    ({ barId, row, tick }: GridTap) => {
      const notes = tab.measures.find(({ id }) => id === barId)?.notes.filter(({ string }) => string === row + 1) ?? [];
      setChosen({ barId, string: row + 1, tick: tappedTick(notes, tick, step) });
    },
    [tab.measures, step],
  );

  const joinable = note ? edit.canLink(tab, note) : false;
  const mark = note && tabMarks(tab).get(note.id);

  return (
    <>
      <BarsEditor
        block={tab}
        rows={rows}
        rowHeight={44}
        side={30}
        bars={bars}
        step={step}
        onStep={setStep}
        chosen={place && { ...place, ticks: note?.durationTicks ?? Math.min(stepTicks(step), barLength - place.tick), from: place.string - 1, to: place.string - 1 }}
        onTap={onTap}
        onBar={(barId) => setChosen({ barId, string: chosen?.string ?? 1, tick: 0 })}
        beside={<Button small label={tuningName(tab.tuning, naming)} hint={`Tuning: ${tuningName(tab.tuning, naming)}`} onPress={() => setTuning(true)} />}
      >
        <PlaceText>{place ? `${placeName(tab, place)}, string ${names[place.string - 1]}` : 'Tap a place on the strings, then a number.'}</PlaceText>
        <View style={styles.buttons}>
          <LengthButtons
            ticks={note?.durationTicks ?? length}
            canShorten={(note?.durationTicks ?? length) > stepTicks(step)}
            canLengthen={note ? edit.stepNote(song, tab.id, note.id, step, 1) !== song : length < barLength}
            onChange={onLength}
          />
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
      </BarsEditor>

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
    </>
  );
}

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

const useStyles = themed(() => ({
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  space: { flex: 1 },
}));
