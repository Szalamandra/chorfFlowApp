import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { messageOf } from '@/problem';

/** What a page shows from the database. It is read again whenever the page comes back to the front. */
export function useLoaded<Data>(load: () => Promise<Data>): { data: Data | null; problem: string | null; reload: () => Promise<void> } {
  const [data, setData] = useState<Data | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      load().then(
        (next) => {
          setData(next);
          setProblem(null);
        },
        (error: unknown) => setProblem(messageOf(error)),
      ),
    [load],
  );
  useFocusEffect(useCallback(() => void reload(), [reload]));
  return { data, problem, reload };
}
