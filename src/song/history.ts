// Undo and redo, as a list of earlier versions. See "Undo" in PLAN.md.

const MAX_STEPS = 100;

export type History<T> = {
  past: T[];
  present: T;
  future: T[];
  /** The kind of the last change. The next one of the same kind belongs to the same step. */
  group: string | null;
};

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], group: null });

export function change<T>(history: History<T>, next: T, group: string | null = null): History<T> {
  const { past, present } = history;
  if (next === present) return history;
  const sameStep = group !== null && group === history.group;
  return { past: sameStep ? past : [...past, present].slice(-MAX_STEPS), present: next, future: [], group };
}

export function undo<T>(history: History<T>): History<T> {
  const { past, present, future } = history;
  const last = past.at(-1);
  return last === undefined ? history : { past: past.slice(0, -1), present: last, future: [present, ...future], group: null };
}

export function redo<T>(history: History<T>): History<T> {
  const { past, present, future } = history;
  const [next, ...rest] = future;
  return next === undefined ? history : { past: [...past, present], present: next, future: rest, group: null };
}
