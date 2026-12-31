// Groupings for the Ratings and Decades views (Shelves → More views, 2026-12-08,
// user: "view all 5 star books … view books by their published decade like we
// have in the stats panel"). Both cover the WHOLE library, like the All Time
// "Rating distribution" and "Publication year distribution" charts, so a list's
// count matches the chart bar it came from. (One known difference: Stats also
// counts the ratings of past read-throughs; these lists go by a book's current
// rating.)

// URL keys: /ratings/5 … /ratings/1, /ratings/none; /decades/1890, /decades/unknown.
export const NOT_RATED = 'none';
export const UNKNOWN_DECADE = 'unknown';

export function ratingLabel(key) {
  if (key === NOT_RATED) return 'Not rated';
  const n = Number(key);
  return `${n} ${n === 1 ? 'star' : 'stars'}`;
}

// Books in one rating group. "Not rated" only lists finished/abandoned books:
// an unread book having no rating isn't something to fix.
export function booksWithRating(books, key) {
  if (key === NOT_RATED) return books.filter((b) => !b.rating && (b.status === 'read' || b.status === 'dnf'));
  const n = Number(key);
  return books.filter((b) => b.rating === n);
}

export const RATING_KEYS = ['5', '4', '3', '2', '1', NOT_RATED];

export function decadeOf(book) {
  const y = Number(book.publication_year);
  return book.publication_year != null && Number.isFinite(y) ? Math.floor(y / 10) * 10 : null;
}

export function decadeLabel(key) {
  return key === UNKNOWN_DECADE ? 'Unknown year' : `${key}s`;
}

export function booksInDecade(books, key) {
  if (key === UNKNOWN_DECADE) return books.filter((b) => decadeOf(b) == null);
  const d = Number(key);
  return books.filter((b) => decadeOf(b) === d);
}

// Every decade that has books, newest first (like the Stats chart), then
// "Unknown year" when some books have no first-published year.
export function decadeKeys(books) {
  const decades = [...new Set(books.map(decadeOf).filter((d) => d != null))].sort((a, b) => b - a);
  const keys = decades.map(String);
  if (books.some((b) => decadeOf(b) == null)) keys.push(UNKNOWN_DECADE);
  return keys;
}

// Back-button label on a book page opened from one of these lists.
export function groupBackLabel(fromPath) {
  const key = decodeURIComponent(fromPath.split('/').pop());
  return fromPath.startsWith('/ratings/') ? ratingLabel(key) : decadeLabel(key);
}
