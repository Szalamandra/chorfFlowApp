import { Text, type TextProps } from 'react-native';

/** Text in a place that can't grow with it, such as a piano key. It follows the phone's font size only as far as it fits. */
export function FixedText(props: TextProps) {
  return <Text maxFontSizeMultiplier={1.3} {...props} />;
}
