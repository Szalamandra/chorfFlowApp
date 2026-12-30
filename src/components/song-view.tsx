import { useState } from 'react';
import { Linking, Text, useWindowDimensions, View } from 'react-native';

import type { ChordNaming } from '@/music/chord';
import type { SongViewPrefs } from '@/settings/prefs';
import { firstLines, lastBars } from '@/song/first-lines';
import type { Chord, SongDoc } from '@/song/schema';
import { isSheet } from '@/song/sheet';
import { shownItems, showSong, TABS_IN_OWN_KEY, typedTabSize, whyEmpty } from '@/song/shown';
import { themed } from '@/theme';
import { useTextScale } from '@/theme/text-scale';

import { Button } from './button';
import { ChartRows } from './chart-rows';
import { Note } from './note';
import { PianoRows } from './piano-rows';
import { SheetRows } from './sheet-rows';
import { SongHead } from './song-head';
import { SongLine } from './song-line';
import { TabRows, TypedTab } from './tab-rows';

type Props = {
  song: SongDoc;
  view: SongViewPrefs;
  naming: ChordNaming;
  /** Draws only this many lines, see `useGrowing`. */
  first?: number;
  /** For a page that already says it. */
  hideTitle?: boolean;
  /** Gets the chord as it is stored. */
  onChord?: (chord: Chord) => void;
  /** Offered for a song without words or notes. */
  onStart?: () => void;
};

const isWebLink = (link: string) => /^https?:\/\//i.test(link);

/** A song as its view settings ask for it. The song itself never changes here. */
export function SongView({ song, view, naming, first = Infinity, hideTitle = false, onChord, onStart }: Props) {
  const styles = useStyles();
  const [problem, setProblem] = useState<string | null>(null);
  const { layers } = view;
  const fontSize = view.fontSize * useTextScale();
  const { links, notes } = song.meta;
  const shown = showSong(song, view, naming);
  const { sections, chords } = shown;
  // A first guess, until the page knows its real width.
  const [width, setWidth] = useState(useWindowDimensions().width - 32);
  const typedSize = typedTabSize(sections, fontSize, width);
  // A long part is drawn only up to here.
  const last = lastBars(sections, 'lines', first);
  const untilOf = (id: string) => (last?.id === id ? last.bars : undefined);
  const empty = whyEmpty(song, shown, view);
  const open = (key: string) => {
    const chord = chords.get(key);
    if (chord) onChord?.(chord.stored);
  };

  return (
    <View style={styles.song} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <SongHead song={song} view={view} shown={shown} naming={naming} hideTitle={hideTitle} onChord={onChord} />
      {shown.tabsInOwnKey && <Note>{TABS_IN_OWN_KEY}</Note>}

      {firstLines(sections, 'lines', first).map(({ id, label, lines }) => (
        <View key={id} style={styles.section}>
          {label && <Text style={styles.label}>{label}</Text>}
          {shownItems(lines).map((item) => (
            <View key={item.id}>
              {item.kind === 'words' && <SongLine text={item.line.text} chords={item.line.chords} fontSize={fontSize} onChord={onChord && open} tappable={chords} />}
              {item.kind === 'typed' && <TypedTab lines={item.lines} size={typedSize} />}
              {item.kind === 'tab' && <TabRows tab={item.tab} naming={naming} width={width} fontSize={fontSize} until={untilOf(item.id)} />}
              {item.kind === 'chart' && <ChartRows chart={item.chart} width={width} fontSize={fontSize} onChord={onChord && open} tappable={chords} />}
              {item.kind === 'piano' && isSheet(item) && <SheetRows shown={item} naming={naming} width={width} fontSize={fontSize} until={untilOf(item.id)} />}
              {item.kind === 'piano' && !item.sheet && <PianoRows piano={item.piano} accidentals={item.accidentals} naming={naming} width={width} fontSize={fontSize} until={untilOf(item.id)} />}
            </View>
          ))}
        </View>
      ))}
      {empty && !(layers.diagrams && chords.size > 0) && (
        <View style={styles.section}>
          <Note>{empty}</Note>
          {onStart && song.sections.every(({ blocks }) => blocks.length === 0) && <Button label={song.meta.kind === 'lyrics' ? 'Add words' : 'Add notes'} onPress={onStart} />}
        </View>
      )}

      {layers.details && (notes !== '' || links.length > 0) && (
        <View style={[styles.section, styles.about]}>
          <Text style={styles.label}>Notes and links</Text>
          {notes !== '' && <Text style={styles.notes}>{notes}</Text>}
          {links.map((link, i) =>
            isWebLink(link) ? (
              <Text key={i} accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(link).catch(() => setProblem(`This link could not be opened: ${link}`))}>
                {link}
              </Text>
            ) : (
              <Text key={i} style={styles.notes} selectable>{link}</Text>
            ),
          )}
          {problem && <Note kind="danger">{problem}</Note>}
        </View>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  song: { gap: 24 },
  section: { gap: 8 },
  label: { color: c.textSecondary, fontSize: 15, fontWeight: '700' },
  about: { paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border },
  notes: { color: c.text, fontSize: 16, lineHeight: 24 },
  link: { color: c.accentText, fontSize: 16, paddingVertical: 12, textDecorationLine: 'underline' },
}));
