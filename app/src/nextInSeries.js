// Which book Home suggests as "Next in series": the one after a series book you
// finished recently.

const RECENT_DAYS = 60;

// Suggestions the user has skipped, as "series name|position" (lower case). The
// storage name predates this file — keep it, or skipped suggestions come back.
const SKIPPED_KEY = 'rtSeriesHidden';

const seriesKey = (name) => (name || '').trim().toLowerCase();
const skipKey = (series, position) => `${seriesKey(series)}|${position}`;

function skippedSuggestions() {
  try {
    const list = JSON.parse(localStorage.getItem(SKIPPED_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function skipSuggestion(suggestion) {
  try {
    const key = skipKey(suggestion.series, suggestion.position);
    localStorage.setItem(SKIPPED_KEY, JSON.stringify([...skippedSuggestions(), key]));
  } catch {
    // storage unavailable — the suggestion will simply come back
  }
}

function finishedRecently(book) {
  if (book.status !== 'read' || !book.finish_date) return false;
  return new Date(`${book.finish_date}T12:00:00`).getTime() >= Date.now() - RECENT_DAYS * 86400000;
}

const byNewestFinish = (a, b) => (a.finish_date < b.finish_date ? 1 : a.finish_date > b.finish_date ? -1 : 0);

/**
 * Looks at each series with a recent finish, most recent first, and returns the
 * first suggestion worth making, or null:
 *   { series, position, after, book }  — `book` is on your shelves
 *   { series, position, after, book: null } — a gap: you have #1 and #3, not #2
 * It never guesses past the last book you have: a later one may not exist.
 *
 * @param {Array} books the whole library
 * @param {object|null} topOfToRead already shown beside it, so not suggested twice
 */
export function nextInSeries(books, topOfToRead) {
  const skipped = skippedSuggestions();
  const inSeries = books.filter((b) => b.series_name && b.series_position != null);
  const seen = new Set();

  for (const after of inSeries.filter(finishedRecently).sort(byNewestFinish)) {
    const key = seriesKey(after.series_name);
    if (seen.has(key)) continue; // only the latest finish in each series counts
    seen.add(key);

    const next = inSeries
      .filter((b) => seriesKey(b.series_name) === key && b.series_position > after.series_position)
      .sort((a, b) => a.series_position - b.series_position)[0];
    if (!next || ['read', 'reading', 'dnf'].includes(next.status)) continue;

    const series = after.series_name.trim();
    const expected = Math.floor(after.series_position) + 1;
    const isGap = next.series_position >= expected + 1;
    const position = isGap ? expected : next.series_position;
    if (!isGap && next.id === topOfToRead?.id) continue;
    if (skipped.includes(skipKey(series, position))) continue;
    return { series, position, after, book: isGap ? null : next };
  }
  return null;
}
