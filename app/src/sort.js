// Shared book-list sort options for the shelf/wishlist/TBR pages. "Priority"
// only makes sense for to_read-backed views (it's the manual TBR order set
// by the up/down reorder controls) — everywhere else just offers date/title.
export const SORT_OPTIONS_WITH_PRIORITY = [
  { key: 'priority', label: 'TBR order' },
  { key: 'date_added', label: 'Date added' },
  { key: 'date_read', label: 'Date read' },
  { key: 'alphabetical', label: 'Title (A–Z)' },
  { key: 'author_az', label: 'Author (A–Z)' },
];

export const SORT_OPTIONS_DEFAULT = [
  { key: 'date_added', label: 'Date added' },
  { key: 'date_read', label: 'Date read' },
  { key: 'alphabetical', label: 'Title (A–Z)' },
  { key: 'author_az', label: 'Author (A–Z)' },
];

// The Decades view adds "Year published" (oldest first) and uses it by default.
export const SORT_OPTIONS_PUBLISHED = [{ key: 'published', label: 'Year published' }, ...SORT_OPTIONS_DEFAULT];

// "Author (A–Z)" sorts by surname, not however the name happens to be
// stored — books apps conventionally alphabetize by last name, and
// author strings are "First Last" here, so the last word is taken as the
// surname. Good enough without a dedicated surname field.
function authorSortKey(author) {
  const trimmed = (author || '').trim();
  if (!trimmed) return null;
  const words = trimmed.split(/\s+/);
  return words[words.length - 1].toLowerCase();
}

export function sortBooks(books, sortOption) {
  const list = [...books];
  if (sortOption === 'alphabetical') {
    list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  } else if (sortOption === 'author_az') {
    list.sort((a, b) => {
      const keyA = authorSortKey(a.author);
      const keyB = authorSortKey(b.author);
      if (keyA == null && keyB == null) return 0;
      if (keyA == null) return 1;
      if (keyB == null) return -1;
      return keyA.localeCompare(keyB, undefined, { sensitivity: 'base' });
    });
  } else if (sortOption === 'date_read') {
    // Most recently finished first, matching date_added's newest-first
    // convention; books with no finish_date (never finished) sort last.
    list.sort((a, b) => {
      if (!a.finish_date && !b.finish_date) return 0;
      if (!a.finish_date) return 1;
      if (!b.finish_date) return -1;
      return new Date(b.finish_date) - new Date(a.finish_date);
    });
  } else if (sortOption === 'published') {
    // First published, oldest first; books with no year last; ties by title.
    list.sort((a, b) => {
      const ya = a.publication_year ?? Infinity;
      const yb = b.publication_year ?? Infinity;
      if (ya !== yb) return ya - yb;
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  } else if (sortOption === 'priority') {
    list.sort((a, b) => {
      if (a.priority == null && b.priority == null) return 0;
      if (a.priority == null) return 1;
      if (b.priority == null) return -1;
      return a.priority - b.priority;
    });
  } else {
    // date_added — newest first, matching the API's default ordering.
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  return list;
}
