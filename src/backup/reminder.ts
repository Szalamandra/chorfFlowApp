const DAY = 24 * 60 * 60 * 1000;
const REMIND_AFTER_DAYS = 14;

/** The text of the backup reminder, or null when none is due. */
export function backupReminder({ lastExportAt, changed }: { lastExportAt: string | null; changed: boolean }, now: Date): string | null {
  if (!changed) return null;
  if (!lastExportAt) return 'Your songs have no backup yet.';
  const days = Math.floor((now.getTime() - Date.parse(lastExportAt)) / DAY);
  return days > REMIND_AFTER_DAYS ? `Songs have changed since your last backup, ${days} days ago.` : null;
}
