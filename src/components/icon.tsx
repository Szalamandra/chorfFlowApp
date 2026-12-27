import Svg, { Path } from 'react-native-svg';

// Drawn on a square of 24 by 24.
const SHAPES = {
  play: 'M8 5.2c0-.9 1-1.5 1.8-1l10.3 6.7c.8.5.8 1.7 0 2.2L9.8 19.8c-.8.5-1.8-.1-1.8-1z',
  pause: 'M7 4h2.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM14.5 4H17a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  toStart: 'M6 5h1.5a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5v-13A.5.5 0 0 1 6 5zM18.5 6.2v11.6c0 .8-.9 1.3-1.6.8l-7.7-5.8a1 1 0 0 1 0-1.6l7.7-5.8c.7-.5 1.6 0 1.6.8z',
  minus: 'M6 11h12a1 1 0 0 1 0 2H6a1 1 0 0 1 0-2z',
  plus: 'M12 5a1 1 0 0 1 1 1v5h5a1 1 0 0 1 0 2h-5v5a1 1 0 0 1-2 0v-5H6a1 1 0 0 1 0-2h5V6a1 1 0 0 1 1-1z',
  check: 'M9.6 18.2a1.2 1.2 0 0 1-.85-.35l-4.6-4.6a1.2 1.2 0 0 1 1.7-1.7l3.75 3.75 8.55-8.55a1.2 1.2 0 0 1 1.7 1.7l-9.4 9.4a1.2 1.2 0 0 1-.85.35z',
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
