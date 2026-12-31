// Client-side port of server/routes/stats.js — identical queries and logic,
// see that file for the reasoning behind each stat.
import { ensureLocalDb } from '../index.js';

// Two rules, both per user request (2026-10-15/16):
//  1. Only *finished* books (status = 'read') count toward pages — a book you're
//     partway through shouldn't inflate anything.
//  2. A finished book's pages belong to the month/year it was FINISHED in
//     (books.finish_date), exactly like the Books count beside them. They are NOT
//     spread by reading_log date: back-dated books, CSV imports and the
//     "Finished" button all log pages on whatever day the entry was made, which
//     put e.g. 2,424 pages in a month with two finished books (817 pages).
// BOOK_PAGES is a finished book's page count — its total_pages, falling back to
// what was logged for it when the total is unknown.
// PACE_DAYS is how many days a finished book took, start_date..finish_date
// inclusive (min 1). Pace = pages ÷ those days, summed over the books finished in
// the period — a "pages per reading day" that rests on the dates the user keeps,
// NOT on reading_log rows, which are often bulk-dated (back-dated books, the
// "Finished" button) and once produced 1,212 pages/active day for October.
// Books without a usable start date are left out of pace (they still count in
// pages).
//
// READS (2026-11-20, so a re-read doesn't wipe out the earlier read): every
// FINISHED read-through is one row — the book's current read when its status
// is 'read', plus each past read in read_history that was finished (not a
// DNF; rows from before read_history had a status column count as finished).
// Re-reading a book moves its old dates/rating into read_history and sets the
// book back to 'reading', so stats that only looked at books.status = 'read'
// used to drop the earlier read (its book, pages and rating) until the re-read
// was finished. Each finished read now counts in the year it was finished, so
// a book read twice counts twice. Stats queries go
// `FROM ${READS} r JOIN books b ON b.id = r.book_id`: dates and rating come
// from r (that read), everything else (pages, author, genres…) from b.
export const READS = `(
  SELECT id AS book_id, start_date, finish_date, rating FROM books WHERE status = 'read'
  UNION ALL
  SELECT book_id, start_date, finish_date, rating FROM read_history WHERE COALESCE(status, 'read') = 'read'
)`;
const PACE_DAYS = "MAX(1, CAST(julianday(r.finish_date) - julianday(r.start_date) AS INTEGER) + 1)";
const PACE_WHERE =
  "r.start_date IS NOT NULL AND r.start_date != '' AND r.finish_date IS NOT NULL AND julianday(r.start_date) <= julianday(r.finish_date)";
const BOOK_PAGES =
  "COALESCE(NULLIF(b.total_pages, 0), (SELECT SUM(rl.pages_read) FROM reading_log rl WHERE rl.book_id = b.id), 0)";
const FROM_READS = `FROM ${READS} r JOIN books b ON b.id = r.book_id`;
// Every rating given: each book's current rating (any status, as before) plus
// the ratings of its past reads.
const ALL_RATINGS = `(
  SELECT rating FROM books WHERE rating IS NOT NULL
  UNION ALL
  SELECT rating FROM read_history WHERE rating IS NOT NULL
)`;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function splitAuthors(author) {
  return author
    .split(';')
    .map((a) => a.trim())
    .filter(Boolean);
}

function topAuthorsFrom(rows, limit = 10) {
  const counts = new Map();
  for (const { author } of rows) {
    if (!author) continue;
    for (const name of splitAuthors(author)) {
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([author, count]) => ({ author, count }));
}

export async function getStats(query = {}) {
  const db = await ensureLocalDb();
  const year = query.year ? Number(query.year) : new Date().getFullYear();

  const totalBooksRead = db.prepare(`SELECT COUNT(*) AS n FROM ${READS} r`).get().n;

  const totalBooksReadThisYear = db
    .prepare(`SELECT COUNT(*) AS n FROM ${READS} r WHERE strftime('%Y', r.finish_date) = ?`)
    .get(String(year)).n;

  const totalPagesRead = db.prepare(`SELECT COALESCE(SUM(${BOOK_PAGES}), 0) AS n ${FROM_READS}`).get().n;

  const totalPagesReadThisYear = db
    .prepare(
      `SELECT COALESCE(SUM(${BOOK_PAGES}), 0) AS n ${FROM_READS} WHERE strftime('%Y', r.finish_date) = ?`
    )
    .get(String(year)).n;

  const currentlyReading = db.prepare("SELECT COUNT(*) AS n FROM books WHERE status = 'reading'").get().n;

  const avgRating = db.prepare(`SELECT AVG(rating) AS avg FROM ${ALL_RATINGS}`).get().avg;
  const avgRatingThisYear = db
    .prepare(
      `SELECT AVG(r.rating) AS avg FROM ${READS} r WHERE r.rating IS NOT NULL AND strftime('%Y', r.finish_date) = ?`
    )
    .get(String(year)).avg;

  const booksByMonthRows = db
    .prepare(
      `SELECT CAST(strftime('%m', r.finish_date) AS INTEGER) AS month, COUNT(*) AS n
       FROM ${READS} r
       WHERE strftime('%Y', r.finish_date) = ?
       GROUP BY month`
    )
    .all(String(year));

  const pagesByMonthRows = db
    .prepare(
      `SELECT CAST(strftime('%m', r.finish_date) AS INTEGER) AS month, COALESCE(SUM(${BOOK_PAGES}), 0) AS n
       ${FROM_READS}
       WHERE strftime('%Y', r.finish_date) = ?
       GROUP BY month`
    )
    .all(String(year));

  const paceByMonthRows = db
    .prepare(
      `SELECT CAST(strftime('%m', r.finish_date) AS INTEGER) AS month,
              COALESCE(SUM(${BOOK_PAGES}), 0) AS pages, SUM(${PACE_DAYS}) AS days
       ${FROM_READS}
       WHERE ${PACE_WHERE} AND strftime('%Y', r.finish_date) = ?
       GROUP BY month`
    )
    .all(String(year));

  const booksByMonthMap = new Map(booksByMonthRows.map((r) => [r.month, r.n]));
  const pagesByMonthMap = new Map(pagesByMonthRows.map((r) => [r.month, r.n]));
  const paceByMonthMap = new Map(paceByMonthRows.map((r) => [r.month, r]));

  const monthly = MONTH_NAMES.map((name, idx) => {
    const pages = pagesByMonthMap.get(idx + 1) || 0;
    const paceRow = paceByMonthMap.get(idx + 1);
    return {
      month: name,
      books: booksByMonthMap.get(idx + 1) || 0,
      pages,
      pace: paceRow && paceRow.days ? Math.round((paceRow.pages / paceRow.days) * 10) / 10 : 0,
    };
  });

  const topAuthorsAllTime = topAuthorsFrom(
    db.prepare(`SELECT b.author ${FROM_READS} WHERE b.author IS NOT NULL`).all()
  );
  const topAuthorsThisYear = topAuthorsFrom(
    db
      .prepare(
        `SELECT b.author ${FROM_READS} WHERE b.author IS NOT NULL AND strftime('%Y', r.finish_date) = ?`
      )
      .all(String(year))
  );

  const genreBreakdown = db
    .prepare(
      `SELECT g.name, COUNT(bg.book_id) AS count
       FROM genres g
       JOIN book_genres bg ON bg.genre_id = g.id
       GROUP BY g.id
       ORDER BY count DESC`
    )
    .all();

  const ratingDistribution = db
    .prepare(`SELECT rating, COUNT(*) AS count FROM ${ALL_RATINGS} GROUP BY rating ORDER BY rating`)
    .all();

  const availableYears = [
    ...new Set([
      ...db
        .prepare(
          `SELECT DISTINCT strftime('%Y', date) AS y FROM reading_log
           UNION
           SELECT DISTINCT strftime('%Y', finish_date) AS y FROM books WHERE finish_date IS NOT NULL
           UNION
           SELECT DISTINCT strftime('%Y', finish_date) AS y FROM read_history WHERE finish_date IS NOT NULL
           UNION
           SELECT DISTINCT strftime('%Y', date) AS y FROM purchases`
        )
        .all()
        .map((r) => Number(r.y))
        .filter(Boolean),
      new Date().getFullYear(),
    ]),
  ].sort((a, b) => b - a);

  const booksByYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y, COUNT(*) AS n
       FROM ${READS} r
       WHERE r.finish_date IS NOT NULL
       GROUP BY y`
    )
    .all();

  const pagesByYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y, COALESCE(SUM(${BOOK_PAGES}), 0) AS n
       ${FROM_READS}
       WHERE r.finish_date IS NOT NULL
       GROUP BY y`
    )
    .all();

  const paceByYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y,
              COALESCE(SUM(${BOOK_PAGES}), 0) AS pages, SUM(${PACE_DAYS}) AS days
       ${FROM_READS}
       WHERE ${PACE_WHERE}
       GROUP BY y`
    )
    .all();

  const spentByYearRows = db
    .prepare(`SELECT strftime('%Y', date) AS y, SUM(price) AS n FROM purchases GROUP BY y`)
    .all();

  const yearSet = new Set([
    ...booksByYearRows.map((r) => r.y),
    ...pagesByYearRows.map((r) => r.y),
    ...spentByYearRows.map((r) => r.y),
  ]);
  const booksByYearMap = new Map(booksByYearRows.map((r) => [r.y, r.n]));
  const pagesByYearMap = new Map(pagesByYearRows.map((r) => [r.y, r.n]));
  const paceByYearMap = new Map(paceByYearRows.map((r) => [r.y, r]));
  const spentByYearMap = new Map(spentByYearRows.map((r) => [r.y, r.n]));

  const yearly = [...yearSet]
    .sort()
    .map((y) => {
      const pages = pagesByYearMap.get(y) || 0;
      const paceRow = paceByYearMap.get(y);
      return {
        year: y,
        books: booksByYearMap.get(y) || 0,
        pages,
        pace: paceRow && paceRow.days ? Math.round((paceRow.pages / paceRow.days) * 10) / 10 : 0,
        spent: Math.round((spentByYearMap.get(y) || 0) * 100) / 100,
      };
    });

  const totalSpent = db.prepare('SELECT COALESCE(SUM(price), 0) AS n FROM purchases').get().n;
  const totalSpentThisYear = db
    .prepare("SELECT COALESCE(SUM(price), 0) AS n FROM purchases WHERE strftime('%Y', date) = ?")
    .get(String(year)).n;
  const booksPurchasedCount = db.prepare('SELECT COUNT(DISTINCT book_id) AS n FROM purchases').get().n;
  const avgSpentPerBook = booksPurchasedCount ? Math.round((totalSpent / booksPurchasedCount) * 100) / 100 : null;

  const pageLengthBuckets = [
    { label: 'Under 200', min: 0, max: 199 },
    { label: '200–349', min: 200, max: 349 },
    { label: '350–499', min: 350, max: 499 },
    { label: '500–699', min: 500, max: 699 },
    { label: '700+', min: 700, max: Infinity },
  ];
  const bookPageCounts = db
    .prepare('SELECT total_pages FROM books WHERE total_pages IS NOT NULL AND total_pages > 0')
    .all()
    .map((r) => r.total_pages);
  const pageLengthDistribution = pageLengthBuckets.map((b) => ({
    label: b.label,
    count: bookPageCounts.filter((p) => p >= b.min && p <= b.max).length,
  }));

  const genreYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y, g.name AS genre, COUNT(*) AS n
       ${FROM_READS}
       JOIN book_genres bg ON bg.book_id = b.id
       JOIN genres g ON g.id = bg.genre_id
       WHERE r.finish_date IS NOT NULL
       GROUP BY y, genre`
    )
    .all();
  const topGenreNames = genreBreakdown.slice(0, 6).map((g) => g.name);
  const genreYears = [...new Set(genreYearRows.map((r) => r.y))].sort();
  const genreByYear = genreYears.map((y) => {
    const row = { year: y };
    let other = 0;
    for (const r of genreYearRows) {
      if (r.y !== y) continue;
      if (topGenreNames.includes(r.genre)) row[r.genre] = r.n;
      else other += r.n;
    }
    if (other > 0) row.Other = other;
    return row;
  });
  const genreSeries = [...topGenreNames, ...(genreByYear.some((r) => 'Other' in r) ? ['Other'] : [])];

  const ratingYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y, r.rating AS rating, COUNT(*) AS n
       FROM ${READS} r
       WHERE r.finish_date IS NOT NULL AND r.rating IS NOT NULL
       GROUP BY y, rating`
    )
    .all();
  const ratingYears = [...new Set(ratingYearRows.map((r) => r.y))].sort();
  const ratingByYear = ratingYears.map((y) => {
    const row = { year: y };
    for (const r of ratingYearRows) {
      if (r.y === y) row['★'.repeat(r.rating)] = r.n;
    }
    return row;
  });
  const ratingYearSeries = ['★', '★★', '★★★', '★★★★', '★★★★★'];

  const pubDecadeYearRows = db
    .prepare(
      `SELECT strftime('%Y', r.finish_date) AS y, b.publication_year AS publication_year
       ${FROM_READS}
       WHERE r.finish_date IS NOT NULL AND b.publication_year IS NOT NULL`
    )
    .all()
    .map((r) => ({ y: r.y, decade: Math.floor(r.publication_year / 10) * 10 }));
  const pubDecadeYears = [...new Set(pubDecadeYearRows.map((r) => r.y))].sort();
  const publicationDecadeSeries = [...new Set(pubDecadeYearRows.map((r) => r.decade))]
    .sort((a, b) => a - b)
    .map((d) => `${d}s`);
  const publicationDecadeByYear = pubDecadeYears.map((y) => {
    const row = { year: y };
    for (const r of pubDecadeYearRows) {
      if (r.y !== y) continue;
      const label = `${r.decade}s`;
      row[label] = (row[label] || 0) + 1;
    }
    return row;
  });

  const daysToFinishByFormat = db
    .prepare(
      `SELECT b.format AS format, AVG(julianday(r.finish_date) - julianday(r.start_date)) AS avgDays, COUNT(*) AS n
       ${FROM_READS}
       WHERE b.format IS NOT NULL AND r.start_date IS NOT NULL AND r.finish_date IS NOT NULL
       GROUP BY b.format
       ORDER BY avgDays ASC`
    )
    .all()
    .map((r) => ({ format: r.format, avgDays: Math.round(r.avgDays * 10) / 10, count: r.n }));

  const pubYears = db
    .prepare('SELECT publication_year FROM books WHERE publication_year IS NOT NULL')
    .all()
    .map((r) => r.publication_year);
  const decadeCounts = new Map();
  for (const y of pubYears) {
    const decade = Math.floor(y / 10) * 10;
    decadeCounts.set(decade, (decadeCounts.get(decade) || 0) + 1);
  }
  const publicationDecades = [...decadeCounts.keys()]
    .sort((a, b) => a - b)
    .map((d) => ({ label: `${d}s`, count: decadeCounts.get(d) }));

  // Pages logged on books still in progress (reading/paused) — not counted until
  // the book is marked read. DNF books are deliberately not listed: their pages
  // never will be, so "not counted *yet*" would be misleading.
  // Not counted anywhere above — surfaced on the Stats page so the exclusion is
  // visible instead of looking like missing pages.
  const uncountedRows = db
    .prepare(
      `SELECT b.title AS title, b.status AS status, SUM(rl.pages_read) AS pages
       FROM reading_log rl
       JOIN books b ON b.id = rl.book_id
       WHERE b.status IN ('reading', 'paused')
         -- a re-read only lists the pages logged since it was restarted; the
         -- earlier read's pages already count (see READS)
         AND (b.times_read = 0 OR b.start_date IS NULL OR rl.date >= b.start_date)
       GROUP BY b.id
       HAVING pages > 0
       ORDER BY pages DESC`
    )
    .all();

  // Read books missing something the stats need, so the Stats page can say why
  // they don't fully count: no finish date = in no year, no page count = no pages.
  const undatedReadCount = db
    .prepare(`SELECT COUNT(*) AS n FROM books WHERE status = 'read' AND (finish_date IS NULL OR finish_date = '')`)
    .get().n;
  const noPagesReadCount = db
    .prepare(`SELECT COUNT(*) AS n FROM books WHERE status = 'read' AND (total_pages IS NULL OR total_pages = 0)`)
    .get().n;

  return {
    year,
    uncountedRows,
    undatedReadCount,
    noPagesReadCount,
    availableYears: availableYears.length ? availableYears : [year],
    totalBooksRead,
    totalBooksReadThisYear,
    totalPagesRead,
    totalPagesReadThisYear,
    currentlyReading,
    avgRating: avgRating ? Number(avgRating.toFixed(2)) : null,
    avgRatingThisYear: avgRatingThisYear ? Number(avgRatingThisYear.toFixed(2)) : null,
    monthly,
    yearly,
    topAuthorsAllTime,
    topAuthorsThisYear,
    genreBreakdown,
    ratingDistribution,
    pageLengthDistribution,
    genreByYear,
    genreSeries,
    ratingByYear,
    ratingYearSeries,
    daysToFinishByFormat,
    publicationDecades,
    publicationDecadeByYear,
    publicationDecadeSeries,
    totalSpent: Math.round(totalSpent * 100) / 100,
    totalSpentThisYear: Math.round(totalSpentThisYear * 100) / 100,
    avgSpentPerBook,
    booksPurchasedCount,
  };
}
