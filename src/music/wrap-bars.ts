// Puts bars into rows. Guitar tabs and piano notes both use this. See "Guitar tabs: showing them" in PLAN.md.

/**
 * `width` of a bar is the least it needs. Rows are stretched to fill the room, except the last one, which is
 * stretched at most as much as the one above it.
 */
export const wrapBars = <Bar extends { width: number }>(bars: readonly Bar[], room: number): Wrapped<Bar>[] => [...wrapOneByOne(bars, room)];

type Wrapped<Bar> = { bars: Bar[]; stretch: number };

/** The same, but a row is made only when it is asked for, and so are its bars. */
export function* wrapOneByOne<Bar extends { width: number }>(bars: Iterable<Bar>, room: number): Generator<Wrapped<Bar>, undefined> {
  let group: Bar[] = [];
  let [used, above] = [0, 1];
  for (const bar of bars) {
    if (group.length > 0 && used + bar.width > room) {
      above = Math.max(1, room / used);
      yield { bars: group, stretch: above };
      [group, used] = [[], 0];
    }
    group.push(bar);
    used += bar.width;
  }
  if (group.length > 0) yield { bars: group, stretch: Math.min(above, Math.max(1, room / used)) };
  return undefined;
}
