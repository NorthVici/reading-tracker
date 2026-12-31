// When the last full backup was taken (downloaded, or restored from — either
// way a copy of the data exists off the phone). Stored in localStorage like the
// accent colour and currency: it's a per-device fact, not part of the library,
// and it must NOT be in the backup file itself.
const KEY = 'lastBackupAt';
export const BACKUP_NAG_DAYS = 14;

export function markBackedUp() {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    // private mode etc. — the reminder just keeps nagging, which is the safe failure
  }
}

export function getLastBackup() {
  try {
    const v = localStorage.getItem(KEY);
    return v ? new Date(v) : null;
  } catch {
    return null;
  }
}

// null = never backed up on this device.
export function daysSinceBackup() {
  const last = getLastBackup();
  if (!last || Number.isNaN(last.getTime())) return null;
  return Math.floor((Date.now() - last.getTime()) / 86400000);
}

export function backupIsStale() {
  const d = daysSinceBackup();
  return d === null || d >= BACKUP_NAG_DAYS;
}
