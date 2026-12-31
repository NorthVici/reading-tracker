// "Estimated finish" for a book you're reading, from what you've actually logged.
//
// History of getting this wrong (all reported by the user):
//  1. pages ÷ distinct log dates over the whole log — a book whose pages were
//     logged in one lump claimed hundreds of pages a day.
//  2. pages in the last 14 days ÷ days since the book's START DATE — a book added
//     part-way through (started on the 12th, first logged on the 15th) counted the
//     days before the first entry as zero-page days: 150 pages over 3 logged days
//     (50/day) showed as 21.4/day.
//
// Now: take the entries from the last 14 days, and divide their pages by the span
// from the FIRST of those entries to the last day that is over — today if you've
// logged today, otherwise yesterday (today isn't finished yet), so a stretch of
// days with nothing logged since your last entry still drags the pace down, which
// is right. The start date is deliberately ignored: it can predate the first log
// by any amount. Fewer than two logged days gives no estimate — one entry can't
// show a pace (and a lump entry would look like a huge one).
const WINDOW_DAYS = 14;

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromISO, toISO) {
  // noon avoids daylight-saving off-by-ones
  return Math.round((new Date(`${toISO}T12:00:00`) - new Date(`${fromISO}T12:00:00`)) / 86400000);
}

export function estimateFinish(book, today = new Date()) {
  if (!book || book.status !== 'reading' || !book.total_pages || !book.readingLog?.length) return null;
  const remaining = book.total_pages - book.current_page;
  if (remaining <= 0) return null;

  const todayISO = iso(today);
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - (WINDOW_DAYS - 1));
  const cutoffISO = iso(cutoff);

  const recent = book.readingLog.filter((e) => e.date >= cutoffISO && e.date <= todayISO);
  const dates = [...new Set(recent.map((e) => e.date))].sort();
  if (dates.length < 2) return null;

  const pages = recent.reduce((sum, e) => sum + e.pages_read, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const lastDay = dates[dates.length - 1] === todayISO ? todayISO : iso(yesterday);
  const span = Math.max(1, daysBetween(dates[0], lastDay) + 1);
  const pace = pages / span;
  if (!(pace > 0)) return null;

  const daysRemaining = Math.ceil(remaining / pace);
  const finish = new Date(today);
  finish.setDate(finish.getDate() + daysRemaining);
  return {
    pace: Math.round(pace * 10) / 10,
    daysRemaining,
    finishDate: finish.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    finishISO: iso(finish), // Home shows it as a short DD/MM
  };
}
