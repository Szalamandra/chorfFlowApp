import { useState } from 'react';
import { Linking, Text, View } from 'react-native';

import type { ChordNaming } from '@/music/chord';
import type { SongViewPrefs } from '@/settings/prefs';
import type { Chord, SongDoc } from '@/song/schema';
import { showSong } from '@/song/shown';
import { themed } from '@/theme';

import { Button } from './button';
import { Note } from './note';
import { SongHead } from './song-head';
import { SongLine } from './song-line';

type Props = {
  song: SongDoc;
  view: SongViewPrefs;
  naming: ChordNaming;
  /** Gets the chord as it is stored. */
  onChord?: (chord: Chord) => void;
  /** Offered for a song without words. */
  onAddWords?: () => void;
};

const isWebLink = (link: string) => /^https?:\/\//i.test(link);

/** A song as its view settings ask for it. The song itself never changes here. */
export function SongView({ song, view, naming, onChord, onAddWords }: Props) {
  const styles = useStyles();
  const [problem, setProblem] = useState<string | null>(null);
  const { layers, fontSize } = view;
  const { links, notes } = song.meta;
  const { sections, chords } = showSong(song, view, naming);
  const open = (name: string) => {
    const chord = chords.get(name);
    if (chord) onChord?.(chord.stored);
  };

  return (
    <View style={styles.song}>
      <SongHead song={song} view={view} chords={chords} naming={naming} onChord={onChord} />

      {sections.map(({ id, label, lines }) => (
        <View key={id} style={styles.section}>
          {label && <Text style={styles.label}>{label}</Text>}
          {lines.map((line) => (
            <View key={line.id}>
              <SongLine text={line.text} chords={line.chords} fontSize={fontSize} onChord={onChord && open} tappable={chords} />
            </View>
          ))}
        </View>
      ))}
      {song.sections.length === 0 && (
        <View style={styles.section}>
          <Note>This song has no words yet.</Note>
          {onAddWords && <Button label="Add words" onPress={onAddWords} />}
        </View>
      )}
      {!layers.lyrics && !layers.chords && !layers.diagrams && <Note>Lyrics and chords are hidden. Open Display to show them again.</Note>}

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
