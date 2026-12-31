// The rules behind "Pick for me" on the To Read shelf (PickForMeModal.jsx).

export const LENGTH_OPTIONS = [
  { key: '', label: 'Any length' },
  { key: 'short', label: 'Short (under 300)' },
  { key: 'medium', label: 'Medium (300–500)' },
  { key: 'long', label: 'Long (500+)' },
];

export const NO_FILTERS = { length: '', genre: '', format: '', owned: false };

const LENGTH_TESTS = {
  short: (pages) => pages < 300,
  medium: (pages) => pages >= 300 && pages <= 500,
  long: (pages) => pages > 500,
};

export function matchesFilters(book, { length, genre, format, owned }) {
  // A book with no page count can't be judged, so any length filter drops it.
  if (length && !(book.total_pages && LENGTH_TESTS[length](book.total_pages))) return false;
  if (genre && !book.genres?.some((g) => g.name === genre)) return false;
  if (format && book.format !== format) return false;
  if (owned && !book.purchases?.length) return false;
  return true;
}

// Books that have waited longer are likelier to come up: from 1× for one added
// today, rising to 3× after a year.
function weight(book) {
  const added = book.created_at ? new Date(`${book.created_at.replace(' ', 'T')}Z`).getTime() : NaN;
  const daysWaiting = Number.isFinite(added) ? Math.max(0, (Date.now() - added) / 86400000) : 0;
  return 1 + Math.min(2, daysWaiting / 180);
}

// A random book from the list, by weight, or null if it's empty.
export function pickRandom(books) {
  let left = Math.random() * books.reduce((sum, b) => sum + weight(b), 0);
  for (const book of books) {
    left -= weight(book);
    if (left <= 0) return book;
  }
  return books[books.length - 1] || null;
}
