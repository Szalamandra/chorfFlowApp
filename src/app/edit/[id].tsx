import { randomUUID } from 'expo-crypto';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from 'zustand';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ChoiceRow } from '@/components/choice-row';
import { ArrangeBar } from '@/components/editor/arrange-bar';
import { ChordPicker } from '@/components/editor/chord-picker';
import { EditorHeader } from '@/components/editor/editor-header';
import { EditorLine, type ChordStyle } from '@/components/editor/editor-line';
import { PasteSheet } from '@/components/editor/paste-sheet';
import { TypingBar } from '@/components/editor/typing-bar';
import { Note } from '@/components/note';
import { readPasted, type Pasted } from '@/components/pasted-text';
import type { Place } from '@/components/song-line';
import { TabRows } from '@/components/tab-rows';
import { formatKey } from '@/music/chord';
import { splitLetters } from '@/music/graphemes';
import { chooseAccidentals, formatTones, storeChord, transposeKey } from '@/music/transpose';
import { useSettings } from '@/settings/settings-context';
import { copyChords } from '@/song/copy-chords';
import * as edit from '@/song/edit';
import { addTab } from '@/song/edit-tab';
import type { Chord, LyricLine, SongDoc } from '@/song/schema';
import { sectionNames } from '@/song/section-names';
import { joinToAbove, typeInLine, type Typing } from '@/song/typing';
import { shownShift } from '@/song/view';
import { openSong } from '@/storage/editor';
import { useOpenSong } from '@/storage/use-open-song';
import { themed } from '@/theme';

const FONT_SIZE = 20;

type Mode = 'words' | 'chords' | 'arrange';
type Picking = { lineId: string; chordId: string | null; at: number };

export default function EditScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, song } = useOpenSong(id);
  const focused = useIsFocused();
  if (song && state.status === 'ok') return <Editor song={song} shift={shownShift(song.meta.capo, state.view)} focused={focused} />;
  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title: 'Edit' }} />
      {state.status === 'problem' && <Note kind="danger">{state.problem}</Note>}
    </View>
  );
}

type EditorProps = { song: SongDoc; shift: number; focused: boolean };

/** While the tab editor is on top of this page, it waits with drawing the changes. */
const Editor = memo(EditorPage, (_, { focused }) => !focused);

function EditorPage({ song, shift }: EditorProps) {
  const styles = useStyles();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { bottom, left, right } = useSafeAreaInsets();
  const { chordNaming: naming } = useSettings().settings;
  const problem = useStore(openSong.store, (state) => state.problem);
  const [width, setWidth] = useState(Math.min(960, useWindowDimensions().width));
  const [mode, setMode] = useState<Mode>('words');
  const [typing, setTyping] = useState<Typing | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [arranging, setArranging] = useState<string | null>(null);
  const [pasted, setPasted] = useState<Pasted>({ text: '', naming, roles: new Map() });
  const [pasting, setPasting] = useState(false);
  // Lines whose copied chords are only roughly in place.
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const chosen = mode === 'words' ? (typing?.id ?? null) : mode === 'arrange' ? arranging : null;
  const { keepVisible, scrollProps, lineRef } = useKeepVisible(chosen, song);

  const allChords = song.sections.flatMap(({ blocks }) => blocks.flatMap((block) => (block.type === 'lyric' ? block.chords.map(({ chord }) => chord) : [])));
  const screenKey = song.meta.key ? formatKey(transposeKey(song.meta.key, shift), naming) : null;
  const chordStyle: ChordStyle = { shift, accidentals: chooseAccidentals(song.meta.key, shift, allChords), naming };

  // Undo can take away the line or the chord that was being edited.
  const typedLine = edit.findLine(song, typing?.id ?? null);
  const typedSection = song.sections.find((section) => section.id === typing?.id);
  const pickedLine = edit.findLine(song, picking?.lineId ?? null);
  const pickedChord = pickedLine?.chords.find((mark) => mark.id === picking?.chordId);

  const onPlace = useCallback(
    (line: LyricLine, { at, chord }: Place) => {
      if (mode === 'chords') setPicking({ lineId: line.id, chordId: chord === null ? null : (line.chords[chord]?.id ?? null), at });
      else if (mode === 'arrange') setArranging(line.id);
      else setTyping({ id: line.id, cursor: splitLetters(line.text).slice(0, at).join('').length });
    },
    [mode],
  );
  const onChecked = useCallback(({ id }: LyricLine) => setUnchecked((lines) => new Set([...lines].filter((other) => other !== id))), []);

  /** Runs a change that also says where typing goes on. */
  const changeAndGo = (change: (song: SongDoc) => { song: SongDoc; next: Typing | null }, group?: string) => {
    let next: Typing | null = null;
    openSong.change((current) => {
      const result = change(current);
      next = result.next;
      return result.song;
    }, group);
    if (next) setTyping(next);
  };
  const addLine = (sectionId: string) => {
    const lineId = randomUUID();
    openSong.change((current) => edit.addLine(current, sectionId, () => lineId));
    setTyping({ id: lineId, cursor: 0 });
  };
  const addSection = () => {
    const [sectionId, lineId] = [randomUUID(), randomUUID()];
    openSong.change((current) => edit.addSections(current, [{ id: sectionId, label: '', blocks: [{ type: 'lyric', id: lineId, text: '', chords: [] }] }]));
    setTyping({ id: lineId, cursor: 0 });
  };
  const openTab = (tabId: string) => router.push({ pathname: '/tab/[id]', params: { id: song.id, tab: tabId } });
  /** Puts a tab below the chosen line, or into a new section at the end. */
  const newTab = (below: string | null) => {
    const tabId = randomUUID();
    let first = true;
    openSong.change((current) =>
      addTab(current, below, () => {
        if (!first) return randomUUID();
        first = false;
        return tabId;
      }),
    );
    setTyping(null);
    openTab(tabId);
  };
  const nameSection = (sectionId: string, name: string) => {
    openSong.change((current) => edit.renameSection(current, sectionId, name));
    setTyping({ id: sectionId, cursor: name.length });
  };
  const deleteTypedLine = (lineId: string) => {
    const blocks = edit.findSection(song, lineId)?.blocks ?? [];
    const above = edit.lineAbove(song, lineId);
    const below = edit.findLine(song, blocks[blocks.findIndex((block) => block.id === lineId) + 1]?.id ?? null);
    openSong.change((current) => edit.remove(current, lineId));
    setTyping(above ? { id: above.id, cursor: above.text.length } : below ? { id: below.id, cursor: 0 } : null);
  };

  const choose = (chord: Chord, from: 'song' | 'screen') => {
    if (!picking) return;
    openSong.change((current) => {
      const stored = from === 'song' ? chord : storeChord(current, chord, shift);
      return pickedChord ? edit.replaceChord(current, pickedChord.id, stored) : edit.addChord(current, picking.lineId, picking.at, stored, randomUUID);
    });
    setPicking(null);
  };
  const step = (direction: edit.Direction) => {
    if (!picking || !pickedLine) return;
    if (pickedChord) return openSong.change((current) => edit.stepChord(current, pickedChord.id, direction));
    const places = edit.chordPlaces(pickedLine.text);
    const at = direction > 0 ? places.find((place) => place > picking.at) : places.findLast((place) => place < picking.at);
    if (at !== undefined) setPicking({ ...picking, at });
  };

  const arrange = (change: (song: SongDoc) => SongDoc) => {
    setMessage(null);
    openSong.change(change);
  };
  const makeCopy = () => {
    if (!arranging) return;
    const ids: string[] = [];
    const newId = () => ids[ids.push(randomUUID()) - 1] ?? '';
    arrange((current) => edit.copy(current, arranging, newId));
    // The copy is chosen, so it can be moved right away.
    if (ids[0]) setArranging(ids[0]);
  };
  const copyChordsFrom = (fromId: string) => {
    if (!arranging) return;
    let check: string[] = [];
    arrange((current) => {
      const result = copyChords(current, fromId, arranging, randomUUID);
      if (result.song === current) setMessage('No chords were copied, because every line there already has chords, or has no matching line.');
      check = result.check;
      return result.song;
    });
    setUnchecked((lines) => new Set([...lines, ...check]));
  };
  const addPasted = () => {
    openSong.change((current) => {
      const { sections } = readPasted(pasted, randomUUID);
      const stored = (line: LyricLine) => ({ ...line, chords: line.chords.map((mark) => ({ ...mark, chord: storeChord(current, mark.chord, shift) })) });
      return edit.addSections(
        current,
        sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => (block.type === 'lyric' ? stored(block) : block)) })),
      );
    });
    setPasted({ ...pasted, text: '', roles: new Map() });
    setPasting(false);
  };

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={headerHeight}>
      <EditorHeader title="Edit" onDone={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/song/[id]', params: { id: song.id } }))} />
      <View style={[styles.top, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
        {problem && <Note kind="danger">{problem}</Note>}
        <ChoiceRow
          label="What to edit"
          hideLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: 'words', label: 'Words' },
            { value: 'chords', label: 'Chords' },
            { value: 'arrange', label: 'Arrange' },
          ]}
        />
        {shift !== 0 && (
          <Note>{`Chords are shown ${screenKey ? `in ${screenKey}` : `moved by ${formatTones(shift)}`}, as on the song page.`}</Note>
        )}
        {mode === 'arrange' && !message && !edit.findSection(song, arranging) && <Note>Tap a line or a section name to move, copy or delete it.</Note>}
        {message && <Note kind="warning">{message}</Note>}
      </View>

      <ScrollView
        {...scrollProps}
        style={styles.scroll}
        onContentSizeChange={(contentWidth) => setWidth(contentWidth)}
        contentContainerStyle={{ gap: 24, paddingTop: 8, paddingBottom: 48 + bottom, paddingLeft: 16 + left, paddingRight: 16 + right }}
        keyboardShouldPersistTaps="handled"
        onLayout={keepVisible}>
        {song.sections.map((section) => (
          <View key={section.id} style={styles.section}>
            {mode !== 'chords' ? (
              <Pressable
                ref={chosen === section.id ? lineRef : undefined}
                accessibilityRole="button"
                accessibilityLabel={section.label ? `Section name, ${section.label}` : mode === 'words' ? 'Name this section' : 'Section without a name'}
                style={[styles.name, chosen === section.id && styles.chosen]}
                onPress={() => (mode === 'words' ? setTyping({ id: section.id, cursor: section.label.length }) : setArranging(section.id))}>
                <Text style={[styles.label, !section.label && styles.unnamed]}>{section.label || (mode === 'words' ? 'Name this section' : 'Section without a name')}</Text>
              </Pressable>
            ) : (
              section.label !== '' && <Text style={styles.label}>{section.label}</Text>
            )}
            {section.blocks.map((block) => {
              const marked = chosen === block.id || (mode === 'arrange' && chosen === section.id);
              if (block.type === 'lyric')
                return (
                  <EditorLine
                    key={block.id}
                    ref={chosen === block.id ? lineRef : undefined}
                    line={block}
                    {...chordStyle}
                    placing={mode === 'chords'}
                    chosen={marked}
                    check={unchecked.has(block.id)}
                    onChecked={onChecked}
                    onPlace={onPlace}
                  />
                );
              if (block.type === 'tab')
                return (
                  <Pressable
                    key={block.id}
                    ref={chosen === block.id ? lineRef : undefined}
                    accessibilityRole="button"
                    accessibilityLabel={mode === 'arrange' ? 'Guitar tab' : 'Edit this guitar tab'}
                    style={[styles.tab, marked && styles.chosen]}
                    onPress={() => (mode === 'arrange' ? setArranging(block.id) : openTab(block.id))}>
                    <TabRows tab={block} naming={naming} width={width - 32 - left - right} fontSize={FONT_SIZE} />
                  </Pressable>
                );
              return null;
            })}
            {mode === 'words' && section.blocks.length === 0 && <Button label="Add a line" onPress={() => addLine(section.id)} />}
          </View>
        ))}
        {mode === 'words' && (
          <View style={styles.add}>
            <Button label={song.sections.length === 0 ? 'Start writing' : 'Add section'} onPress={addSection} />
            <Button label="Add guitar tab" onPress={() => newTab(null)} />
            <Button label="Paste lyrics and chords" onPress={() => setPasting(true)} />
          </View>
        )}
        {mode !== 'words' && song.sections.length === 0 && <Note>This song is still empty. Start under Words.</Note>}
      </ScrollView>

      {mode === 'words' && typing && (typedLine || typedSection) && (
        <View style={{ paddingBottom: bottom }}>
          <TypingBar
            target={typing}
            label={typedLine ? 'Line' : 'Section name'}
            value={typedLine?.text ?? typedSection?.label ?? ''}
            onText={(text, selectionEnd) => {
              if (typedLine) return changeAndGo((current) => typeInLine(current, typedLine.id, text, selectionEnd, randomUUID), `line ${typedLine.id}`);
              if (!typedSection) return;
              const name = text.replace(/[\r\n]+/g, ' ');
              if (name === text) return openSong.change((current) => edit.renameSection(current, typedSection.id, name), `name ${typedSection.id}`);
              // Enter goes on to the first line.
              const first = typedSection.blocks.find((block) => block.type === 'lyric');
              if (first) setTyping({ id: first.id, cursor: 0 });
              else addLine(typedSection.id);
            }}
            onBackspaceAtStart={() => typedLine && changeAndGo((current) => joinToAbove(current, typedLine.id))}>
            {typedLine?.text.trim() === '' && typedLine.chords.length === 0 && (
              <Button small label="Delete this empty line" onPress={() => deleteTypedLine(typedLine.id)} />
            )}
            <View style={styles.names}>
              <Button small label={typedLine ? 'Guitar tab below this line' : 'Guitar tab in this section'} onPress={() => newTab(typing.id)} />
            </View>
            {typedSection && (
              <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.names}>
                {sectionNames(song, typedSection.id).map((name) => (
                  <Chip key={name} label={name} hint={`Name it ${name}`} chosen={name === typedSection.label} onPress={() => nameSection(typedSection.id, name)} />
                ))}
              </ScrollView>
            )}
          </TypingBar>
        </View>
      )}

      {mode === 'arrange' && arranging && edit.findSection(song, arranging) && (
        <View style={{ paddingBottom: bottom }}>
          <ArrangeBar
            key={arranging}
            song={song}
            id={arranging}
            onMove={(direction) => arrange((current) => edit.move(current, arranging, direction))}
            onCopy={makeCopy}
            onDelete={() => arrange((current) => edit.remove(current, arranging))}
            onSplit={() => arrange((current) => edit.splitSection(current, arranging, randomUUID))}
            onJoin={() => arrange((current) => edit.joinSection(current, arranging))}
            onCopyChords={copyChordsFrom}
          />
        </View>
      )}

      {pasting && (
        <PasteSheet pasted={pasted} screenKey={shift === 0 ? null : (screenKey ?? formatTones(shift))} onChange={setPasted} onAdd={addPasted} onClose={() => setPasting(false)} />
      )}

      {mode === 'chords' && picking && pickedLine && (
        <ChordPicker
          key={`${picking.lineId} ${pickedChord?.id}`}
          {...chordStyle}
          line={pickedLine}
          chordId={pickedChord?.id ?? null}
          at={pickedChord?.at ?? picking.at}
          used={mostUsed(allChords)}
          onChoose={choose}
          onMove={(at) => (pickedChord ? openSong.change((current) => edit.moveChord(current, pickedChord.id, at)) : setPicking({ ...picking, at }))}
          onStep={step}
          onAnother={() => setPicking({ lineId: pickedLine.id, chordId: null, at: pickedChord?.at ?? picking.at })}
          onDelete={() => {
            if (pickedChord) openSong.change((current) => edit.deleteChord(current, pickedChord.id));
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </KeyboardAvoidingView>
  );
}

/** The chords of a song, each once, the most used first. */
function mostUsed(chords: readonly Chord[]): Chord[] {
  const counts = new Map<string, { chord: Chord; count: number }>();
  for (const chord of chords) {
    const key = JSON.stringify(chord);
    counts.set(key, { chord, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 16).map(({ chord }) => chord);
}

/** Scrolls to the chosen line when it is hidden, also when the keyboard takes away half of the page. */
function useKeepVisible(chosen: string | null, song: SongDoc) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const line = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const keepVisible = useCallback(() => {
    const [list, item] = [scroller.current, line.current];
    if (!list || !item) return;
    (list as unknown as ComponentRef<typeof View>).measureInWindow((_x, top, _w, height) => {
      item.measureInWindow((_lineX, lineTop, _lineW, lineHeight) => {
        const above = lineTop - top - 12;
        const below = lineTop + lineHeight + 12 - (top + height);
        if (above < 0) list.scrollTo({ y: Math.max(0, offset.current + above) });
        else if (below > 0) list.scrollTo({ y: offset.current + Math.min(below, above) });
      });
    });
  }, []);
  useEffect(() => {
    if (chosen) keepVisible();
    // The chosen line also has to stay visible when it is moved.
  }, [chosen, song, keepVisible]);
  return {
    keepVisible,
    lineRef: line,
    scrollProps: {
      ref: scroller,
      scrollEventThrottle: 16,
      onScroll: ({ nativeEvent }: { nativeEvent: { contentOffset: { y: number } } }) => {
        offset.current = nativeEvent.contentOffset.y;
      },
    },
  };
}

const useStyles = themed((c) => ({
  page: { flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center' },
  top: { gap: 8, paddingBottom: 8 },
  scroll: { flex: 1 },
  section: { gap: 4 },
  // Reaches a little past the words, so the highlight doesn't touch them.
  name: { minHeight: 40, justifyContent: 'center', borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8 },
  label: { color: c.textSecondary, fontSize: 15, fontWeight: '700' },
  unnamed: { fontWeight: '400', fontStyle: 'italic' },
  chosen: { backgroundColor: c.surfaceRaised },
  add: { gap: 8 },
  names: { flexDirection: 'row', gap: 6 },
  tab: { borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 6 },
}));
