// Client-side port of server/routes/lookup.js. Open Library is a public
// internet API — reaching it never needed the PC in the first place, so in
// local mode the browser just calls it directly instead of going through
// the Express proxy. (The proxy's original purpose was convenience/response
// shaping, not working around a CORS block.) This is the one piece of the
// standalone app that still needs real internet access — there's no way
// around that for looking up a book you don't already own data for.
import { LocalApiError } from '../errors.js';
import { plainDescription } from '../../plainDescription.js';
import { withGoogleKey } from '../../googleBooksKey.js';

async function fetchWithRetry(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000); // Open Library can take 10 s
  try {
    try {
      return await fetch(url, { signal: controller.signal });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      return await fetch(url, { signal: controller.signal });
    }
  } finally {
    clearTimeout(timeout);
  }
}

// Open Library often appends a "----------" rule followed by source notes
// ("Also contained in…", "([source][1])" footnote links) to the real blurb —
// keep only the blurb, and treat anything left that's too short to be one as
// no description at all.
function cleanDescription(text) {
  let t = text.replace(/\r\n?/g, '\n');
  t = t.split(/\n\s*-{3,}\s*(?:\n|$)/)[0];
  t = t.replace(/\(\[source\]\[\d+\]\)/g, '').replace(/^\[\d+\]:.*$/gm, '');
  t = plainDescription(t.trim());
  return t.length >= 20 ? t : null;
}

function extractDescription(record) {
  if (!record || !record.description) return null;
  if (typeof record.description === 'string') return cleanDescription(record.description);
  if (typeof record.description === 'object' && typeof record.description.value === 'string') {
    return cleanDescription(record.description.value);
  }
  return null;
}

async function fetchWorkDetails(workKey) {
  try {
    const response = await fetchWithRetry(`https://openlibrary.org${workKey}.json`);
    if (!response.ok) return { description: null, firstYear: null };
    const work = await response.json();
    // publication_year in this app means the year the work was FIRST published,
    // not the year of whichever edition was looked up. Open Library keeps that on
    // the work record, never the edition's publish_date.
    const m = /\b(1\d{3}|20\d{2})\b/.exec(String(work.first_publish_date ?? ''));
    return { description: extractDescription(work), firstYear: m ? Number(m[1]) : null };
  } catch {
    return { description: null, firstYear: null };
  }
}

async function fetchWorkDescription(workKey) {
  return (await fetchWorkDetails(workKey)).description;
}

// The work record's first_publish_date is often a later edition's date (checked
// 2026-10-22: Pride and Prejudice 1853, The Shining 1992, 1984 blank). The search
// index's first_publish_year, which the title search already uses, got 4 of the same
// 5 right, so it is preferred; the work record is only the fallback.
async function fetchSearchFirstYear(isbn) {
  try {
    const response = await fetchWithRetry(
      `https://openlibrary.org/search.json?q=isbn:${encodeURIComponent(isbn)}&fields=first_publish_year&limit=1`,
    );
    if (!response.ok) return null;
    const year = (await response.json()).docs?.[0]?.first_publish_year;
    return Number.isInteger(year) ? year : null;
  } catch {
    return null;
  }
}

async function fetchWorkDetailsByIsbn(isbn) {
  try {
    const editionRes = await fetchWithRetry(`https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`);
    if (!editionRes.ok) return { description: null, firstYear: null };
    const edition = await editionRes.json();
    const workKey = edition.works?.[0]?.key;
    if (!workKey) return { description: null, firstYear: null };
    return await fetchWorkDetails(workKey);
  } catch {
    return { description: null, firstYear: null };
  }
}

export async function lookupDescription(key) {
  if (!key || !key.startsWith('/works/')) return { description: null };
  return { description: await fetchWorkDescription(key) };
}

export async function lookupByIsbn(isbnRaw) {
  const isbn = (isbnRaw || '').replace(/[^0-9Xx]/g, '');
  if (!isbn) throw new LocalApiError(400, 'ISBN is required');

  const url = `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`;

  try {
    const response = await fetchWithRetry(url);
    if (!response.ok) {
      throw new LocalApiError(502, `Lookup service returned ${response.status}`);
    }

    const data = await response.json();
    const book = data[`ISBN:${isbn}`];
    if (!book) return { results: await googleByIsbn(isbn) };

    const [{ description, firstYear: workYear }, searchYear] = await Promise.all([
      fetchWorkDetailsByIsbn(isbn),
      fetchSearchFirstYear(isbn),
    ]);
    const firstYear = searchYear ?? workYear;

    return {
      results: [
        {
          title: book.title,
          author: (book.authors || []).map((a) => a.name).join('; ') || null,
          total_pages: book.number_of_pages || null,
          publication_year: firstYear,
          cover_url: book.cover?.medium || book.cover?.large || null,
          isbn,
          description,
        },
      ],
    };
  } catch (err) {
    // Open Library down or slow: Google Books may still know the ISBN.
    const fallback = await googleByIsbn(isbn);
    if (fallback.length) return { results: fallback };
    if (err instanceof LocalApiError) throw err;
    const message = err.name === 'AbortError' ? 'Lookup service timed out' : 'Lookup failed';
    throw new LocalApiError(502, message);
  }
}

// Google Books for an ISBN Open Library doesn't know (common for recent UK
// paperbacks: 6 of the 25 newest ISBNs in the 08/12 library). Uses the user's
// own key when one is saved in Settings (anonymous use is usually refused).
// Best effort: any failure gives no results. The year is Open Library's
// first-published year when it has one — Google's date is the edition's.
async function googleByIsbn(isbn) {
  try {
    const res = await fetchWithRetry(withGoogleKey(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`));
    if (!res.ok) return [];
    const v = (await res.json()).items?.[0]?.volumeInfo;
    if (!v?.title) return [];
    const thumb = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || null;
    return [
      {
        title: v.title,
        author: (v.authors || []).join('; ') || null,
        total_pages: v.pageCount || null,
        publication_year: await fetchSearchFirstYear(isbn).catch(() => null),
        // zoom=1 is the real cover (zoom=2 can be Google's "image not available").
        cover_url: thumb ? thumb.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : null,
        isbn,
        description: v.description ? cleanDescription(v.description.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")) : null,
      },
    ];
  } catch {
    return [];
  }
}

export async function lookupBooks(queryRaw) {
  const query = (queryRaw || '').trim();
  if (!query) throw new LocalApiError(400, 'Query is required');

  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=8&fields=title,author_name,number_of_pages_median,first_publish_year,cover_i,isbn,key`;

  try {
    const response = await fetchWithRetry(url);
    if (!response.ok) {
      throw new LocalApiError(502, `Lookup service returned ${response.status}`);
    }

    const data = await response.json();
    const results = (data.docs || [])
      .filter((d) => d.title)
      .map((d) => ({
        title: d.title,
        author: (d.author_name || [])[0] || null,
        total_pages: d.number_of_pages_median || null,
        publication_year: d.first_publish_year || null,
        cover_url: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
        isbn: (d.isbn || [])[0] || null,
        key: d.key || null,
      }));

    return { results };
  } catch (err) {
    if (err instanceof LocalApiError) throw err;
    const message = err.name === 'AbortError' ? 'Lookup service timed out' : 'Lookup failed';
    throw new LocalApiError(502, message);
  }
}
