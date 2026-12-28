/** What went wrong, for a sentence on the screen. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const notSaved = (error: unknown): string => `Not saved: ${messageOf(error)}`;
