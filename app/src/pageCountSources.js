// Finding a page count for a book that has none, from Open Library then Google
// Books. Used by components/FindPagesModal.jsx. Returns { pages, source } or null
// and writes nothing. Matching follows the same strict rule as covers (see
// bookSources.js): the ISBN, or an equal title and a matching author surname.
import { authorMatches, getJson, normTitle, sleep, surnames } from './bookSources.js';

// Outside this range it's a data-entry slip (a "1 page" record), not a book.
function plausiblePages(value) {
  const pages = Number(value);
  return Number.isFinite(pages) && pages >= 16 && pages <= 5000 ? Math.round(pages) : null;
}

const withoutBrackets = (title) => (title || '').replace(/\s*\([^)]*\)/g, '');

async function viaOpenLibraryIsbn(book, signal) {
  if (!book.isbn) return null;
  const edition = await getJson(`https://openlibrary.org/isbn/${encodeURIComponent(book.isbn)}.json`, signal);
  return plausiblePages(edition?.number_of_pages);
}

async function viaOpenLibrarySearch(book, signal) {
  const params = new URLSearchParams({
    title: withoutBrackets(book.title),
    limit: '6',
    fields: 'title,author_name,number_of_pages_median',
  });
  if (book.author) params.set('author', book.author.split(';')[0].trim());
  const data = await getJson(`https://openlibrary.org/search.json?${params}`, signal);
  const want = normTitle(book.title);
  const match = (data?.docs || []).find(
    (d) =>
      normTitle(d.title) === want &&
      authorMatches(book.author, d.author_name) &&
      plausiblePages(d.number_of_pages_median)
  );
  return match ? plausiblePages(match.number_of_pages_median) : null;
}

async function viaGoogleIsbn(book, signal) {
  if (!book.isbn) return null;
  const data = await getJson(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(book.isbn)}&maxResults=3`,
    signal
  );
  return (data?.items || []).map((x) => plausiblePages(x.volumeInfo?.pageCount)).find(Boolean) || null;
}

async function viaGoogleSearch(book, signal) {
  const title = withoutBrackets(book.title).replace(/"/g, '');
  const surname = surnames(book.author)[0];
  const q = `intitle:"${title}"${surname ? ` inauthor:${surname}` : ''}`;
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8`, signal);
  const want = normTitle(book.title);
  const match = (data?.items || []).find(
    (x) =>
      normTitle(x.volumeInfo?.title) === want &&
      authorMatches(book.author, x.volumeInfo?.authors) &&
      plausiblePages(x.volumeInfo?.pageCount)
  );
  return match ? plausiblePages(match.volumeInfo.pageCount) : null;
}

const STEPS = [
  { find: viaOpenLibraryIsbn, source: 'Open Library' },
  { find: viaOpenLibrarySearch, source: 'Open Library' },
  { find: viaGoogleIsbn, source: 'Google Books' },
  { find: viaGoogleSearch, source: 'Google Books' },
];

export async function findPageCount(book, signal) {
  for (const { find, source } of STEPS) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const pages = await find(book, signal);
    if (pages) return { pages, source };
    await sleep(100); // be polite to the free APIs
  }
  return null;
}
