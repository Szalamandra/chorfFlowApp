// Piano notes as sheet music, as the view settings of a song ask for them.
import type { ChordNaming } from '@/music/chord';
import { layoutOneByOne, layoutSheet, type SheetRow } from '@/music/sheet-layout';

import { firstRows } from './first-lines';
import type { ShownPiano } from './shown';

/** The distance between two staff lines, compared with the words. */
export const STAFF_SCALE = 0.4;

export type ShownSheet = Omit<ShownPiano, 'sheet'> & { sheet: NonNullable<ShownPiano['sheet']> };
export const isSheet = (shown: ShownPiano): shown is ShownPiano & ShownSheet => shown.sheet !== null;

type Args = [shown: Pick<ShownSheet, 'piano' | 'accidentals' | 'sheet'>, naming: ChordNaming, width: number, fontSize: number, maxHeight?: number];
const layoutArgs = (...[{ piano, accidentals, sheet }, naming, width, fontSize, maxHeight]: Args): Parameters<typeof layoutSheet> => [
  piano,
  { width, size: fontSize * STAFF_SCALE, key: sheet.key, accidentals, names: sheet.names ? naming : null, maxHeight },
];

/** The rows of sheet music for a width. The screen, practice mode and the PDF all use these. */
export const sheetRows = (...args: Args): SheetRow[] => layoutSheet(...layoutArgs(...args));

/** Gives the same rows up to the one with a bar, and makes no more than these. */
export function growingSheetRows(...args: Args): (until: number) => readonly SheetRow[] {
  const coming = layoutOneByOne(...layoutArgs(...args));
  let rows: readonly SheetRow[] = [];
  return (until) => {
    while ((rows.at(-1)?.bars.at(-1)?.number ?? 0) < until) {
      const { value: row } = coming.next();
      if (!row) break;
      rows = [...rows, row];
    }
    return firstRows(rows, until);
  };
}
