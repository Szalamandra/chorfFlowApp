// Only the parts of the shape library that ChordFlow uses.
declare module '@tombatossals/chords-db/lib/guitar.json' {
  type Position = {
    /** Lowest string first. -1 is muted, 0 open, and other numbers count from baseFret. */
    frets: number[];
    fingers: number[];
    baseFret: number;
    barres: number[];
  };
  const library: { chords: Record<string, { key: string; suffix: string; positions: Position[] }[]> };
  export default library;
}
