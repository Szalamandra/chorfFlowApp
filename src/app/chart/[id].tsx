import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from 'zustand';

import { Button } from '@/components/button';
import { CHART_GAP, CHART_SCALE, ChartRowPicture } from '@/components/chart-rows';
import { Chip } from '@/components/chip';
import { BarMenu } from '@/components/editor/bar-strip';
import { BlockPage, placeName, PlaceText } from '@/components/editor/bars-editor';
import { addLastBar, changeBar } from '@/components/editor/blocks';
import { ChordChoice, chordName } from '@/components/editor/chord-choice';
import { FONT_SIZE, type ChordStyle } from '@/components/editor/editor-line';
import { FixedText } from '@/components/fixed-text';
import { Note } from '@/components/note';
import { Sheet } from '@/components/sheet';
import { layoutChart } from '@/music/chart-layout';
import { beatName, chartPlaces } from '@/music/chart-places';
import { chooseAccidentals, formatTones, storeChord } from '@/music/transpose';
import { useSettings } from '@/settings/settings-context';
import { chordsOf, mostUsed } from '@/song/chords-of';
import * as edit from '@/song/edit-chart';
import type { ChartBlock, Chord, SongDoc } from '@/song/schema';
import { nameChart } from '@/song/shown';
import { shownShift } from '@/song/view';
import { openSong } from '@/storage/editor';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

export default function ChartScreen() {
  const { id, chart: chartId } = useLocalSearchParams<{ id: string; chart: string }>();
  const { state, song } = useOpenSong(id);
  const chart = song && edit.findChart(song, chartId);
  return (
    <BlockPage title="Chord chart" songId={id} state={state} gone={song && !chart ? 'This chart is not in the song any more. Redo brings it back if you have just undone it.' : null}>
      {song && chart && state.status === 'ok' && <ChartEditor song={song} chart={chart} shift={shownShift(song.meta.capo, state.view)} />}
    </BlockPage>
  );
}

function ChartEditor({ song, chart, shift }: { song: SongDoc; chart: ChartBlock; shift: number }) {
  const styles = useStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  const window = useWindowDimensions();
  const aside = window.width > window.height;
  const { chordNaming: naming } = useSettings().settings;
  const problem = useStore(openSong.store, (state) => state.problem);
  const fontSize = FONT_SIZE * useTextScale();
  const [width, setWidth] = useState(0);
  const { measures, timeSignature } = chart;
  const [chosen, setChosen] = useState<edit.ChartPlace | null>({ barId: measures[0]?.id ?? '', tick: 0 });
  const [choosing, setChoosing] = useState(false);

  const accidentals = chooseAccidentals(song.meta.key, shift, chordsOf(song));
  const chordStyle: ChordStyle = { shift, accidentals, naming };
  const rows = width > 0 ? layoutChart(nameChart(chart, (chord) => ({ name: chordName(chord, chordStyle) })), width, fontSize * CHART_SCALE) : [];

  // Undo can take away the chosen bar.
  const barIndex = measures.findIndex(({ id }) => id === chosen?.barId);
  const place = barIndex >= 0 ? chosen : null;
  const bar = measures[barIndex];
  const chord = place && edit.chartChordAt(chart, place)?.chord;

  const goTo = (barId: string) => setChosen({ barId, tick: 0 });
  const choose = (next: Chord, from: 'song' | 'screen') => {
    setChoosing(false);
    if (place) openSong.change((current) => edit.putChartChord(current, chart.id, place, from === 'song' ? next : storeChord(current, next, shift), randomUUID));
  };

  // Keeps the chosen bar on the screen.
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const seen = useRef({ top: 0, height: 0 });
  const rowIndex = rows.findIndex(({ bars }) => bars.some(({ id }) => id === place?.barId));
  const rowTop = rows.slice(0, Math.max(0, rowIndex)).reduce((sum, { height }) => sum + height + fontSize * CHART_GAP, 0);
  const rowHeight = rows[rowIndex]?.height ?? 0;
  const [listHeight, setListHeight] = useState(0);
  useEffect(() => {
    if (rowHeight === 0 || listHeight === 0) return;
    const { top } = seen.current;
    if (rowTop < top) list.current?.scrollTo({ y: rowTop, animated: true });
    else if (rowTop + rowHeight + 2 * EDGE > top + listHeight) list.current?.scrollTo({ y: rowTop + rowHeight + 2 * EDGE - listHeight, animated: true });
  }, [rowTop, rowHeight, listHeight]);

  const places = chartPlaces(timeSignature);
  // Two rows with the same number of places, so that the beats stand below each other.
  const inRow = places.length <= 6 ? places.length : Math.min(6, Math.ceil(places.length / 2));
  const placeRows = Array.from({ length: Math.ceil(places.length / inRow) }, (_, i) => places.slice(i * inRow, (i + 1) * inRow));
  const used = mostUsed(song);

  return (
    <View style={[styles.page, { paddingLeft: left, paddingRight: right }, aside && styles.pageAside]}>
      <View style={styles.main}>
        {(problem || shift !== 0) && (
          <View style={styles.notes}>
            {problem && <Note kind="danger">{problem}</Note>}
            {shift !== 0 && <Note>{`Chords are shown moved by ${formatTones(shift)}, as on the song page.`}</Note>}
          </View>
        )}
        <ScrollView
          ref={list}
          style={styles.list}
          contentContainerStyle={styles.chart}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            seen.current.top = nativeEvent.contentOffset.y;
          }}
          onLayout={({ nativeEvent }) => setListHeight(nativeEvent.layout.height)}>
          <View style={{ gap: fontSize * CHART_GAP }} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
            {rows.map((row) => (
              <ChartRowPicture key={row.id} row={row} onBar={goTo} chosenBar={place?.barId ?? null} />
            ))}
          </View>
        </ScrollView>
      </View>

      <ScrollView
        style={[styles.tools, aside ? styles.toolsAside : styles.toolsBelow]}
        contentContainerStyle={[styles.toolsContent, { paddingBottom: aside ? 8 : 10 + bottom }, aside && styles.toolsContentAside]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <View style={styles.space}>
            <PlaceText>{place ? `${placeName(chart, place)}${chord ? `: ${chordName(chord, chordStyle)}` : ''}` : 'Tap a bar in the chart.'}</PlaceText>
          </View>
          <BarMenu
            number={place ? barIndex + 1 : null}
            what="chords"
            empty={!bar || bar.chords.length === 0}
            only={measures.length === 1}
            onAction={(action) => {
              if (!place) return;
              const next = changeBar(chart, place.barId, action);
              if (next !== place.barId) goTo(next);
            }}
          />
        </View>
        {placeRows.map((row) => (
          <View key={row[0]} style={styles.places}>
            {row.map((tick) => {
              const there = place && edit.chartChordAt(chart, { barId: place.barId, tick });
              return (
                <PlaceButton
                  key={tick}
                  beat={beatName(tick, timeSignature)}
                  chord={there ? chordName(there.chord, chordStyle) : null}
                  chosen={place?.tick === tick}
                  disabled={!place}
                  onPress={() => place && setChosen({ ...place, tick })}
                />
              );
            })}
            {/* Keeps a shorter last row in line with the one above. */}
            {row.length < inRow && <View style={{ flex: inRow - row.length }} />}
          </View>
        ))}
        {used.length > 0 && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.used}>
            {used.map((other) => {
              const name = chordName(other, chordStyle);
              return <Chip key={name} label={name} hint={`Put ${name} here`} gold disabled={!place} onPress={() => choose(other, 'song')} />;
            })}
          </ScrollView>
        )}
        <View style={styles.row}>
          <Button small label={used.length > 0 ? 'Another chord' : 'Choose a chord'} disabled={!place} onPress={() => setChoosing(true)} />
          <Button small label="Delete" hint="Delete this chord" disabled={!chord} onPress={() => place && openSong.change((current) => edit.deleteChartChord(current, chart.id, place))} />
          <View style={styles.space} />
          <Button small label="Next bar" disabled={!place} onPress={() => goTo(measures[barIndex + 1]?.id ?? addLastBar(chart.id))} />
        </View>
      </ScrollView>

      {choosing && place && (
        <Sheet title={placeName(chart, place)} onClose={() => setChoosing(false)}>
          <ChordChoice {...chordStyle} current={chord ?? undefined} used={[]} onChoose={choose} />
        </Sheet>
      )}
    </View>
  );
}

type PlaceButtonProps = { beat: string; chord: string | null; chosen: boolean; disabled: boolean; onPress: () => void };

/** A place in the bar, with the chord that starts there. */
function PlaceButton({ beat, chord, chosen, disabled, onPress }: PlaceButtonProps) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Beat ${beat}${chord ? `, ${chord}` : ''}`}
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.place, chosen && styles.chosen, pressed && styles.pressed, disabled && styles.disabled]}>
      <FixedText style={styles.beat}>{beat}</FixedText>
      <FixedText numberOfLines={1} style={styles.chord}>
        {chord ?? ' '}
      </FixedText>
    </Pressable>
  );
}

/** The empty space above and below the chart. */
const EDGE = 12;

const useStyles = themed((c) => ({
  page: { flex: 1 },
  pageAside: { flexDirection: 'row' },
  main: { flex: 1 },
  notes: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  list: { flex: 1 },
  chart: { paddingHorizontal: 16, paddingVertical: EDGE, width: '100%', maxWidth: 960, alignSelf: 'center' },
  tools: { backgroundColor: c.surface, borderColor: c.border, flexGrow: 0 },
  toolsBelow: { borderTopWidth: 1, maxHeight: '65%' },
  toolsAside: { width: 372, borderLeftWidth: 1 },
  toolsContent: { gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  toolsContentAside: { flexGrow: 1, justifyContent: 'center' },
  places: { flexDirection: 'row', gap: 5 },
  place: { flex: 1, minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  chosen: { borderColor: c.accentText, borderWidth: 2 },
  pressed: { backgroundColor: c.border },
  disabled: { opacity: 0.5 },
  beat: { color: c.textSecondary, fontSize: 13 },
  chord: { color: c.accentText, fontSize: 15, fontWeight: '600' },
  used: { gap: 5 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  space: { flex: 1 },
}));
