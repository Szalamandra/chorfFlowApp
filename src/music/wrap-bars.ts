// Puts bars into rows. Guitar tabs and piano notes both use this. See "Guitar tabs: showing them" in PLAN.md.

/**
 * `width` of a bar is the least it needs. Rows are stretched to fill the room, except the last one, which is
 * stretched at most as much as the one above it.
 */
export function wrapBars<Bar extends { width: number }>(bars: readonly Bar[], room: number): { bars: Bar[]; stretch: number }[] {
  const groups: Bar[][] = [];
  let used = Infinity;
  for (const bar of bars) {
    if (used + bar.width > room) {
      groups.push([]);
      used = 0;
    }
    groups.at(-1)?.push(bar);
    used += bar.width;
  }
  let above = 1;
  return groups.map((group, row) => {
    const full = Math.max(1, room / group.reduce((sum, bar) => sum + bar.width, 0));
    above = row === groups.length - 1 ? Math.min(above, full) : full;
    return { bars: group, stretch: above };
  });
}
