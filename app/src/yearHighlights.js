// The highlight boxes on the year wrap-up image, as [label, value, detail]. In
// order of interest: the image shows the first four that apply.

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const bookCount = (n) => `${n} ${n === 1 ? 'book' : 'books'}`;

// [value, count] of the most common value; ties go to the first alphabetically.
function mostCommon(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0];
}

const newestFirst = (a, b) => ((a.finish_date || '') < (b.finish_date || '') ? 1 : -1);

export function yearHighlights(books) {
  const highlights = [];

  const best = books.filter((b) => b.rating).sort((a, b) => b.rating - a.rating || newestFirst(a, b))[0];
  if (best) {
    const stars = '★'.repeat(Math.round(best.rating));
    highlights.push(['Highest rated', best.title, best.author ? `${stars} · ${best.author}` : stars]);
  }

  const withPages = books.filter((b) => b.total_pages);
  const longest = [...withPages].sort((a, b) => b.total_pages - a.total_pages)[0];
  if (longest && longest !== best) {
    highlights.push(['Longest read', longest.title, `${longest.total_pages.toLocaleString('en-GB')} pages`]);
  }

  const genre = mostCommon(books.flatMap((b) => (b.genres || []).map((g) => g.name)));
  if (genre) highlights.push(['Top genre', genre[0], bookCount(genre[1])]);

  const month = mostCommon(books.filter((b) => b.finish_date).map((b) => Number(b.finish_date.slice(5, 7)) - 1));
  if (month) highlights.push(['Busiest month', MONTHS[month[0]], bookCount(month[1])]);

  const author = mostCommon(books.map((b) => b.author).filter(Boolean));
  if (author && author[1] > 1) highlights.push(['Top author', author[0], bookCount(author[1])]);

  if (withPages.length > 1) {
    const shortest = [...withPages].sort((a, b) => a.total_pages - b.total_pages)[0];
    highlights.push(['Shortest read', shortest.title, `${shortest.total_pages} pages`]);
  }

  return highlights;
}
