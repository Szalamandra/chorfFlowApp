import { Pressable, View } from 'react-native';

import { formatLength } from '@/practice/length';
import { themed, useColors } from '@/theme';

import { FixedText } from '../fixed-text';
import { Icon, type IconName } from '../icon';

type Props = {
  playing: boolean;
  passed: number;
  length: number;
  /** The length is a guess of the app. */
  estimated: boolean;
  /** Two short rows for the side of the screen. */
  aside: boolean;
  onPlay: () => void;
  onToStart: () => void;
  onStep: (direction: -1 | 1) => void;
  onLength: () => void;
};

/** The buttons of the practice page. */
export function Controls({ playing, passed, length, estimated, aside, onPlay, onToStart, onStep, onLength }: Props) {
  const styles = useStyles();
  const { glow, onAccent } = useColors();
  const time = formatLength(length);
  return (
    <View style={[styles.controls, aside && styles.aside]}>
      <View style={[styles.group, aside && styles.asideGroup]}>
        <IconButton icon="toStart" label="Back to the start" onPress={onToStart} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={onPlay}
          style={({ pressed }) => [styles.play, { boxShadow: `0 0 20px ${glow}` }, pressed && styles.playPressed]}>
          <Icon name={playing ? 'pause' : 'play'} size={34} color={onAccent} />
        </Pressable>
      </View>
      <View style={styles.group}>
        <IconButton icon="minus" label="Shorter song, scrolls faster" onPress={() => onStep(-1)} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Song length ${estimated ? 'about ' : ''}${time}`} onPress={onLength} style={styles.length}>
          <FixedText style={styles.passed}>{`${formatLength(passed)} of${estimated ? ' about' : ''}`}</FixedText>
          <FixedText style={styles.total}>{time}</FixedText>
        </Pressable>
        <IconButton icon="plus" label="Longer song, scrolls slower" onPress={() => onStep(1)} />
      </View>
    </View>
  );
}

function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { text } = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Icon name={icon} size={24} color={text} />
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  controls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10 },
  aside: { flexDirection: 'column-reverse', justifyContent: 'center', gap: 20, paddingTop: 0 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  asideGroup: { alignSelf: 'stretch', gap: 26 },
  button: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: c.border },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  playPressed: { backgroundColor: c.accentPressed },
  length: { minWidth: 84, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  passed: { color: c.textSecondary, fontSize: 13, fontVariant: ['tabular-nums'] },
  total: { color: c.accentText, fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));
