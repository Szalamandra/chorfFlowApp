import Svg, { Path } from 'react-native-svg';

// Drawn on a square of 24 by 24.
const SHAPES = {
  play: 'M8 5.2c0-.9 1-1.5 1.8-1l10.3 6.7c.8.5.8 1.7 0 2.2L9.8 19.8c-.8.5-1.8-.1-1.8-1z',
  pause: 'M7 4h2.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM14.5 4H17a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  stop: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  toStart: 'M6 5h1.5a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5v-13A.5.5 0 0 1 6 5zM18.5 6.2v11.6c0 .8-.9 1.3-1.6.8l-7.7-5.8a1 1 0 0 1 0-1.6l7.7-5.8c.7-.5 1.6 0 1.6.8z',
  minus: 'M6 11h12a1 1 0 0 1 0 2H6a1 1 0 0 1 0-2z',
  plus: 'M12 5a1 1 0 0 1 1 1v5h5a1 1 0 0 1 0 2h-5v5a1 1 0 0 1-2 0v-5H6a1 1 0 0 1 0-2h5V6a1 1 0 0 1 1-1z',
  check: 'M9.6 18.2a1.2 1.2 0 0 1-.85-.35l-4.6-4.6a1.2 1.2 0 0 1 1.7-1.7l3.75 3.75 8.55-8.55a1.2 1.2 0 0 1 1.7 1.7l-9.4 9.4a1.2 1.2 0 0 1-.85.35z',
  // Two arrows in a circle, and the same with a line through it.
  repeat: 'M7 7h10v2.4a.6.6 0 0 0 1 .4l3.4-3.4a.6.6 0 0 0 0-.8L18 2.200a.6.6 0 0 0-1 .4V5H6a1 1 0 0 0-1 1v5h2zM17 17H7v-2.4a.6.6 0 0 0-1-.4l-3.400 3.400a.6.6 0 0 0 0 .8L6 21.800a.6.6 0 0 0 1-.4V19h11a1 1 0 0 0 1-1v-5h-2z',
  noRepeat: 'M7.800 7H17v2.4a.6.6 0 0 0 1 .4l3.4-3.4a.6.6 0 0 0 0-.8L18 2.200a.6.6 0 0 0-1 .4V5H7.800zM16.200 17H7v-2.400a.6.6 0 0 0-1-.4l-3.400 3.400a.6.6 0 0 0 0 .8L6 21.800a.6.6 0 0 0 1-.4V19h9.200zM3.700 2.700a1 1 0 0 1 1.400 0l16.200 16.200a1 1 0 0 1-1.400 1.400L3.700 4.100a1 1 0 0 1 0-1.400z',
  // Down to a line: on to what comes after the repeat.
  skip: 'M6.900 5h10.200c.8 0 1.300.9.8 1.600l-5.100 7.200a1 1 0 0 1-1.600 0L6.100 6.600C5.600 5.900 6.100 5 6.900 5zM6.500 16.500h11a1 1 0 0 1 0 2h-11a1 1 0 0 1 0-2z',
  // A metronome with its pendulum to the right.
  metronome: 'M9.300 2.500h5.400a1.600 1.600 0 0 1 1.550 1.200l4 15.800a1.600 1.600 0 0 1-1.550 2H5.300a1.600 1.600 0 0 1-1.550-2l4-15.800a1.600 1.600 0 0 1 1.550-1.200zM9.700 4.500L7.100 15h9.800L14.300 4.500zM11.200 15L18.900 4.200L20.300 5.200L13.200 15z',
  // Lines of text with a note.
  words: 'M3.8 5h10.4a.8.8 0 0 1 0 1.6H3.8a.8.8 0 0 1 0-1.6zM3.8 9.6h7.4a.8.8 0 0 1 0 1.6H3.8a.8.8 0 0 1 0-1.6zM3.8 14.2h5.4a.8.8 0 0 1 0 1.6H3.8a.8.8 0 0 1 0-1.6zM17.2 8.4c0-.5.5-.9 1-.7l2.6 1c.3.1.5.4.5.7v1.2c0 .5-.5.8-1 .7l-1.5-.6v6.6a2.9 2.9 0 1 1-1.6-2.6z',
  // A guitar body with its neck, from below left to above right.
  guitar: 'M19.6 2.6l1.8 1.8a.9.9 0 0 1 0 1.3l-1.2 1.2a.9.9 0 0 1-1.2.1l-4.1 4.1c.8 1.3.6 2.7-.5 3.4-.9.6-1.2 1.2-1.3 2.2-.1 2.6-2.3 4.6-5 4.6-3.1 0-5.4-2.3-5.4-5.4 0-2.7 2-4.9 4.6-5 1-.1 1.6-.4 2.2-1.3.7-1.1 2.1-1.3 3.4-.5L17 5a.9.9 0 0 1 .1-1.2l1.2-1.2a.9.9 0 0 1 1.3 0zM8.3 13.6a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z',
} as const;

export type IconName = keyof typeof SHAPES;

/** Only a drawing. The button around it carries the name for screen readers. */
export function Icon({ name, size, color }: { name: IconName; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d={SHAPES[name]} />
    </Svg>
  );
}
