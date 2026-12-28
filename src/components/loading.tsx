import { useEffect, useState } from 'react';

import { Note } from './note';

/** Appears only when something takes longer than a moment, so that quick pages don't flicker. */
export function Loading() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 400);
    return () => clearTimeout(timer);
  }, []);
  return late ? <Note>Loading…</Note> : null;
}
