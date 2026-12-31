// A book's `author` is one text column, "First Last" with "; " between
// co-authors, so the Authors views split it client-side (same rule as
// Top authors in stats.js and Manage authors): a co-written book belongs to
// each of its authors.
export function splitAuthors(author) {
  return (author || '')
    .split(';')
    .map((a) => a.trim())
    .filter(Boolean);
}

// Surname-first sort key ("Agatha Christie" → "christie agatha"), the same
// last-word approximation sort.js uses for "Author (A–Z)".
export function authorSortKey(name) {
  const words = name.toLowerCase().split(/\s+/);
  return `${words[words.length - 1]} ${words.slice(0, -1).join(' ')}`;
}
