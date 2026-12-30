import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Chip } from '@/components/chip';
import { ChoiceRow } from '@/components/choice-row';
import { BarsEditor, BlockPage, LengthButtons, placeName, PlaceText, type BarsEditorHandle } from '@/components/editor/bars-editor';
import { octaveFor, OCTAVES, PianoKeys } from '@/components/editor/piano-keys';
import type { GridBar, GridRow, GridTap } from '@/components/step-grid';
import { noteName } from '@/music/note-names';
import { HANDS } from '@/music/piano-layout';
import { stepDuration, stepTicks, tappedTick, type StepSize } from '@/music/steps';
import { movePiano, pianoAccidentals } from '@/music/transpose';
import { useSettings } from '@/settings/settings-context';
import * as edit from '@/song/edit-piano';
import { heldNotes } from '@/song/held-notes';
import { ticksPerMeasure, type PianoBlock, type SongDoc } from '@/song/schema';
import { openSong } from '@/storage/editor';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

export default function PianoScreen() {
  const { id, piano: pianoId } = useLocalSearchParams<{ id: string; piano: string }>();
  const { state, song } = useOpenSong(id);
  const piano = song && edit.findPiano(song, pianoId);
  return (
    <BlockPage title="Piano notes" songId={id} state={state} gone={song && !piano ? 'These notes are not in the song any more. Redo brings them back if you have just undone them.' : null}>
      {song && piano && state.status === 'ok' && <PianoEditor song={song} stored={piano} transpose={state.view.transpose} />}
    </BlockPage>
  );
}

type Chosen = edit.PianoPlace & {
  /** Only this note, or null for all notes of the hand at this time. */
  noteId: string | null;
};
type EditorProps = {
  song: SongDoc;
  /** As in the song. Everything on the screen is moved by the transpose. */
  stored: PianoBlock;
  transpose: number;
};

function PianoEditor({ song, stored, transpose }: EditorProps) {
  const styles = useStyles();
  const { chordNaming: naming } = useSettings().settings;
  const { width, height } = useWindowDimensions();
  const aside = width > height;
  const editor = useRef<BarsEditorHandle>(null);
  const [step, setStep] = useState<StepSize>(8);
  /** For the next new note. */
  const [length, setLength] = useState(stepTicks(4));
  const [hand, setHand] = useState<edit.Hand>('R');
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [octaves, setOctaves] = useState({ L: 3, R: 4 });

  const accidentals = pianoAccidentals(song, transpose);
  const nameOf = useCallback((midi: number) => noteName(midi, accidentals, naming), [accidentals, naming]);
  const fullName = useCallback((midi: number) => `${nameOf(midi).note}${nameOf(midi).octave}`, [nameOf]);
  const piano = useMemo(() => movePiano(stored, transpose), [stored, transpose]);
  const lanes = useMemo(() => gridLanes(piano), [piano]);
  const rows = useMemo(
    () => lanes.map(({ hand: of, midi }, i): GridRow => ({ name: midi === null ? '' : fullName(midi), ...(lanes[i - 1]?.hand === of ? {} : { heading: HANDS[of] }) })),
    [lanes, fullName],
  );
  const bars = useMemo(() => gridBars(piano, lanes, fullName), [piano, lanes, fullName]);
  const barLength = ticksPerMeasure(piano.timeSignature);

  // Undo can take away the chosen bar or note.
  const place = piano.measures.some(({ id }) => id === chosen?.barId) ? chosen : null;
  const here = place ? edit.notesAt(piano, place) : [];
  const own = here.filter((note) => note.hand === hand);
  const single = own.find(({ id }) => id === place?.noteId);
  const notes = single ? [single] : own;
  const ids = notes.map(({ id }) => id);
  const ticks = notes.length > 0 ? Math.min(...notes.map(({ durationTicks }) => durationTicks)) : length;

  const change = (edited: (song: SongDoc) => SongDoc) => openSong.change(edited);
  const choose = (next: Omit<Chosen, 'hand' | 'noteId'>) => setChosen({ ...next, hand, noteId: null });

  const onKey = (midi: number) => {
    if (!place) return;
    change((current) => edit.tapKey(current, piano.id, place, midi - transpose, length, randomUUID));
    choose(place);
  };
  const onLength = (direction: -1 | 1) => {
    if (notes.length === 0) return setLength(stepDuration(length, step, direction));
    let next = ticks;
    change((current) => {
      const changed = edit.stepNotes(current, piano.id, ids, step, direction);
      const after = edit.findPiano(changed, piano.id);
      const lengths = after ? edit.notesAt(after, place!).flatMap((note) => (ids.includes(note.id) ? [note.durationTicks] : [])) : [];
      if (lengths.length > 0) next = Math.min(...lengths);
      return changed;
    });
    setLength(next);
  };
  const onHand = (next: edit.Hand) => {
    setHand(next);
    if (chosen) setChosen({ ...chosen, hand: next, noteId: null });
    editor.current?.showRow(lanes.findIndex((lane) => lane.hand === next));
  };
  const onTap = useCallback(
    ({ barId, row, tick }: GridTap) => {
      const lane = lanes[row];
      if (!lane) return;
      const played = piano.measures.find(({ id }) => id === barId)?.notes.filter((note) => note.hand === lane.hand) ?? [];
      const onLane = played.filter(({ midi }) => midi === lane.midi);
      const at = tappedTick(onLane, tick, step);
      const note = onLane.find((other) => other.tick === at);
      setHand(lane.hand);
      setChosen({ barId, hand: lane.hand, tick: note ? at : tappedTick(played, tick, step), noteId: note?.id ?? null });
      if (note) setOctaves((current) => ({ ...current, [lane.hand]: octaveFor(note.midi, current[lane.hand]) }));
    },
    [lanes, piano.measures, step],
  );
  const holds = edit.holdsOf(piano, ids);
  const next = place && edit.nextTime(piano, place, ticks);
  const before = place && edit.timeBefore(piano, place, step);
  const go = (time: { barId: string; tick: number }) => {
    choose(time);
    editor.current?.showTime(piano.measures.findIndex(({ id }) => id === time.barId), time.tick);
  };

  const first = lanes.findIndex((lane) => lane.hand === hand);
  const last = lanes.findLastIndex((lane) => lane.hand === hand);
  const lane = single ? lanes.findIndex(({ midi, hand: of }) => of === hand && midi === single.midi) : null;
  const octave = octaves[hand];
  const stepOctave = (direction: -1 | 1) => setOctaves({ ...octaves, [hand]: octave + direction });
  const heard = [...notes].sort((a, b) => a.midi - b.midi).map(({ midi }) => fullName(midi));

  return (
    <BarsEditor
      block={piano}
      rows={rows}
      rowHeight={34}
      side={42}
      bars={bars}
      step={step}
      onStep={setStep}
      chosen={place && { ...place, ticks: Math.min(ticks, barLength - place.tick), from: lane ?? first, to: lane ?? last }}
      onTap={onTap}
      onBar={(barId) => choose({ barId, tick: 0 })}
      ref={editor}>
      {/* On its side, the phone has no height for it. */}
      {!aside && <PlaceText>{place ? `${placeName(piano, place)}, ${HANDS[hand].toLowerCase()}${heard.length > 0 ? `: ${heard.join(' ')}` : ''}` : 'Tap a time in a bar, then the keys.'}</PlaceText>}
      <View style={styles.buttons}>
        <ChoiceRow
          label="Hand"
          hideLabel
          value={hand}
          onChange={onHand}
          options={[
            { value: 'L', label: 'Left' },
            { value: 'R', label: 'Right' },
          ]}
        />
        <Chip label="Hold" hint="Hold into the next bar" chosen={holds.held} disabled={!holds.can} onPress={() => change((current) => edit.holdNotes(current, piano.id, ids, !holds.held, length, randomUUID))} />
        <View style={styles.space} />
        <LengthButtons
          ticks={ticks}
          canShorten={notes.length > 0 ? edit.stepNotes(song, piano.id, ids, step, -1) !== song : length > stepTicks(step)}
          canLengthen={notes.length > 0 ? edit.stepNotes(song, piano.id, ids, step, 1) !== song : length < barLength}
          onChange={onLength}
        />
      </View>
      <View style={styles.buttons}>
        <Chip label="Back" hint="Back in time" disabled={!before} onPress={() => before && go(before)} />
        <Chip label="Next" hint="Next time" disabled={!next} onPress={() => next && go(next)} />
        <Chip label="Delete" hint={notes.length > 1 ? 'Delete these notes' : 'Delete this note'} disabled={notes.length === 0} onPress={() => change((current) => edit.deleteNotes(current, piano.id, ids))} />
        <View style={styles.space} />
        <Chip label={`‹ ${fullName(octave * 12)}`} hint="Lower keys" disabled={octave <= OCTAVES.first} onPress={() => stepOctave(-1)} />
        <Chip label={`${fullName((octave + 2) * 12)} ›`} hint="Higher keys" disabled={octave >= OCTAVES.last} onPress={() => stepOctave(1)} />
      </View>
      <PianoKeys
        octave={octave}
        own={new Set(own.map(({ midi }) => midi))}
        other={new Set(here.filter((note) => note.hand !== hand).map(({ midi }) => midi))}
        nameOf={(midi) => nameOf(midi).note}
        disabled={!place}
        aside={aside}
        onKey={onKey}
      />
    </BarsEditor>
  );
}

type Lane = { hand: edit.Hand; midi: number | null };

/** A row for each pitch in the part, the right hand first. A hand without notes has one empty row. */
function gridLanes({ measures }: PianoBlock): Lane[] {
  const notes = measures.flatMap((bar) => bar.notes);
  return (['R', 'L'] as const).flatMap((hand): Lane[] => {
    const pitches = [...new Set(notes.filter((note) => note.hand === hand).map(({ midi }) => midi))].sort((a, b) => b - a);
    return pitches.length > 0 ? pitches.map((midi) => ({ hand, midi })) : [{ hand, midi: null }];
  });
}

function gridBars(piano: PianoBlock, lanes: readonly Lane[], fullName: (midi: number) => string): GridBar[] {
  const held = heldNotes(piano);
  return piano.measures.map(({ id, notes }) => ({
    id,
    notes: notes.map((note) => ({
      id: note.id,
      row: lanes.findIndex(({ hand, midi }) => hand === note.hand && midi === note.midi),
      tick: note.tick,
      durationTicks: note.durationTicks,
      text: held.from.has(note.id) ? '' : fullName(note.midi).replace(/-?\d+$/, ''),
      outlined: note.hand === 'L',
      from: held.from.has(note.id),
      on: held.on.has(note.id),
      label: `${HANDS[note.hand]}, ${fullName(note.midi)}${held.from.has(note.id) ? ', held from the bar before' : ''}`,
    })),
  }));
}

const useStyles = themed(() => ({
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  space: { flex: 1 },
}));
