// Today as a stored ISO date, in the phone's own time zone (toISOString() would
// give yesterday just after midnight in British Summer Time).
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Formats a stored ISO date (YYYY-MM-DD) as the app's display convention,
// DD/MM/YYYY. Hardcoded rather than left to the browser's locale, so dates
// read consistently regardless of the user's OS/browser settings — native
// `<input type="date">` fields already store/submit ISO and render their
// own locale-aware picker, so this is only for plain-text date display.
export function formatDate(isoDate) {
  if (!isoDate) return null;
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const [, y, mo, d] = m;
  return `${d}/${mo}/${y}`;
}

// How many days a book took, counting both the start and finish day (started and
// finished on the same day = 1 day), the same rule as Home's "Day N" and the Stats
// pace. Null if either date is missing or the finish is before the start. Uses UTC
// so a clock change in between can't make it a day out.
export function daysTaken(startIso, finishIso) {
  if (!startIso || !finishIso) return null;
  const days = Math.round((Date.parse(`${finishIso}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) / 86400000) + 1;
  return Number.isFinite(days) && days >= 1 ? days : null;
}
