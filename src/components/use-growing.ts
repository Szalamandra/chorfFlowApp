import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** Fills any phone, and takes no noticeable time. */
export const FIRST_LINES = 24;
const STEP = 24;
/** This many screens below the visible one are drawn before they are needed. */
const AHEAD = 2;

/**
 * How many lines of a long song a scrolling page has to draw. There are more whenever the end of the drawn ones
 * comes near. `needed` is a line that has to be there in any case, such as the one that is being edited.
 */
export function useGrowing(total: number, needed = 0) {
  const [drawn, setDrawn] = useState(FIRST_LINES);
  const page = useRef({ offset: 0, height: 0, content: 0 });
  const count = Math.max(drawn, needed);
  // Kept, so that the page never gets shorter again.
  if (count > drawn) setDrawn(count);
  const check = useCallback(() => {
    const { offset, height, content } = page.current;
    if (height > 0 && content > 0 && count < total && offset + height * (1 + AHEAD) > content) setDrawn(count + STEP);
  }, [count, total]);
  // Pages without a layout change, such as when lines are deleted, are checked here.
  useEffect(check, [check]);

  return {
    count,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      page.current.offset = nativeEvent.contentOffset.y;
      check();
    },
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      page.current.height = nativeEvent.layout.height;
      check();
    },
    onContentSizeChange: (_width: number, height: number) => {
      page.current.content = height;
      check();
    },
  };
}
