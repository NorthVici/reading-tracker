// Finding a cover for a book that has none, from public sources the browser can
// call directly. Used by components/FindCoversModal.jsx. Nothing here writes to the
// database; it just returns a URL (or null).
//
// Sources, the book's own ISBN first (user, 2026-12-08: a corrected ISBN should
// decide the cover, so the edition behind it beats a title search):
//  1. Open Library cover for the book's exact ISBN.
//  2. (ISBN books) that ISBN's edition record, then other editions of its work —
//     most books whose own edition has no cover image have one on a DIFFERENT
//     edition of the same work. English (or unlabelled) editions only.
//  3. Open Library search by title+author -> that work's cover.
//  4. (only when no ISBN led to a work) other editions of the work the strict
//     title+author match found. Books without an ISBN therefore keep the old order:
//     search cover first, then editions.
//  5. Google Books (ISBN, then title+author) — best-effort ONLY. Without an API key
//     its anonymous daily quota is shared and is usually already used up (HTTP 429
//     "Queries per day"), so the first refusal switches it off for the rest of the
//     run (lookupStats.googleDown) instead of retrying and slowing everything down.
//     Not worth a key: this is a public static site and a key would be public.
//
// Matching is deliberately strict — a wrong cover is worse than none. By title+author
// a result is only accepted when the normalised title is EQUAL (case, a leading
// The/A/An, a "(Series, Book 2)" suffix and a ": subtitle" ignored) AND an author
// surname matches. Same rule as the earlier one-off backfills (see CLAUDE.md,
// "Cover art is backfilled from ISBN").

import { authorMatches, getJson, normTitle, sleep, surnames } from './bookSources.js';
import { looksLikeCover } from './coverCheck.js';

// Does this URL load as a real image? (Cross-origin images can't be inspected with
// fetch, but an <img> can report whether it loaded and how big it came out.)
function imageSize(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 15000); // covers can be slow when Open Library is busy
    img.onload = () => {
      clearTimeout(timer);
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

// Loads and is a real cover (see coverCheck.js) — not a "no image" picture.
async function isRealCover(url) {
  const size = await imageSize(url);
  return !!size && looksLikeCover(size.w, size.h, url);
}

// For a cover already saved on a book: is it a "no image" picture? Only says yes
// when the image loads and fails the check — a cover that can't be loaded right
// now (offline, a slow server) is left alone. Photos (data: URLs) are never touched.
// A saved web cover: 'ok' (a real cover), 'bad' (a "no image" picture) or
// 'unknown' (it didn't load, so it can't be judged — check again next time).
export async function checkSavedCover(url) {
  if (!/^https?:/.test(url || '')) return 'ok';
  const size = await imageSize(url);
  if (!size) return 'unknown';
  return looksLikeCover(size.w, size.h, url) ? 'ok' : 'bad';
}

const olCoverById = (id) => `https://covers.openlibrary.org/b/id/${id}-M.jpg`;

// The first of these Open Library cover ids whose image is a real cover.
async function firstRealOlCover(ids) {
  for (const id of ids.filter((c) => c > 0).slice(0, 3)) {
    const url = olCoverById(id);
    if (await isRealCover(url)) return { url, source: 'Open Library' };
  }
  return null;
}

async function viaOpenLibraryIsbn(book) {
  if (!book.isbn) return null;
  const url = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(book.isbn)}-M.jpg?default=false`;
  return (await isRealCover(url)) ? { url: url.replace('?default=false', ''), source: 'Open Library' } : null;
}

// Every search result that passes the strict title+author rule (Open Library
// often lists the same book as two works, only one of them with a cover).
// Cached per book so steps 3 and 4 share one search.
async function strictSearchDocs(book, signal, ctx) {
  if (ctx.searchDocs) return ctx.searchDocs;
  const params = new URLSearchParams({
    title: book.title.replace(/\s*\([^)]*\)/g, ''),
    limit: '6',
    fields: 'title,author_name,cover_i,key',
  });
  if (book.author) params.set('author', book.author.split(';')[0].trim());
  const data = await getJson(`https://openlibrary.org/search.json?${params}`, signal);
  const want = normTitle(book.title);
  ctx.searchDocs = (data?.docs || []).filter(
    (d) => normTitle(d.title) === want && authorMatches(book.author, d.author_name)
  );
  return ctx.searchDocs;
}

async function viaOpenLibrarySearch(book, signal, ctx) {
  const ids = (await strictSearchDocs(book, signal, ctx)).map((d) => d.cover_i);
  return firstRealOlCover(ids);
}

// The first English (or unlabelled) edition of a work that has a cover.
async function coverFromWorkEditions(workKey, signal) {
  const data = await getJson(`https://openlibrary.org${workKey}/editions.json?limit=60`, signal);
  const isEnglishOrUnknown = (e) => !e.languages?.length || e.languages.some((l) => l.key === '/languages/eng');
  const ids = (data?.entries || [])
    .filter((e) => e.covers?.some((c) => c > 0) && isEnglishOrUnknown(e))
    .map((e) => e.covers.find((c) => c > 0));
  return firstRealOlCover(ids);
}

// The ISBN's own edition record, then other editions of its work. Remembers
// whether the ISBN led to a work, so step 4 doesn't repeat the same search.
async function viaIsbnEditions(book, signal, ctx) {
  if (!book.isbn) return null;
  const edition = await getJson(`https://openlibrary.org/isbn/${encodeURIComponent(book.isbn)}.json`, signal);
  const own = await firstRealOlCover(edition?.covers || []);
  if (own) return own;
  const workKey = edition?.works?.[0]?.key || null;
  if (!workKey) return null;
  ctx.isbnWorkTried = true;
  return coverFromWorkEditions(workKey, signal);
}

// Other editions of the work the strict title+author match finds — only when
// the ISBN didn't already lead to a work.
async function viaSearchEditions(book, signal, ctx) {
  if (ctx.isbnWorkTried) return null;
  for (const doc of (await strictSearchDocs(book, signal, ctx)).slice(0, 3)) {
    const found = doc.key ? await coverFromWorkEditions(doc.key, signal) : null;
    if (found) return found;
  }
  return null;
}

function googleImage(item) {
  const links = item?.volumeInfo?.imageLinks;
  const u = links?.thumbnail || links?.smallThumbnail;
  return u ? u.replace(/^http:/, 'https:').replace('&edge=curl', '') : null;
}

// The bigger zoom=2 image when it's a real cover, else the zoom=1 one, else none.
async function bestGoogleUrl(url) {
  const candidates = url.includes('zoom=1') ? [url.replace('zoom=1', 'zoom=2'), url] : [url];
  for (const candidate of candidates) {
    if (await isRealCover(candidate)) return candidate;
  }
  return null;
}

async function viaGoogleIsbn(book, signal) {
  if (!book.isbn) return null;
  const data = await getJson(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(book.isbn)}&maxResults=3`,
    signal
  );
  const item = data?.items?.find((x) => googleImage(x));
  const url = item && (await bestGoogleUrl(googleImage(item)));
  return url ? { url, source: 'Google Books' } : null;
}

async function viaGoogleSearch(book, signal) {
  const title = book.title.replace(/\s*\([^)]*\)/g, '').replace(/"/g, '');
  const surname = surnames(book.author)[0];
  const q = `intitle:"${title}"${surname ? ` inauthor:${surname}` : ''}`;
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8`, signal);
  const want = normTitle(book.title);
  const item = (data?.items || []).find(
    (x) => googleImage(x) && normTitle(x.volumeInfo?.title) === want && authorMatches(book.author, x.volumeInfo?.authors)
  );
  const url = item && (await bestGoogleUrl(googleImage(item)));
  return url ? { url, source: 'Google Books' } : null;
}

// Tries the sources in order. Returns {url, source} or null. Throws only if the
// AbortSignal fires.
export async function findCover(book, signal) {
  const steps = [viaOpenLibraryIsbn, viaIsbnEditions, viaOpenLibrarySearch, viaSearchEditions, viaGoogleIsbn, viaGoogleSearch];
  const ctx = { isbnWorkTried: false, searchDocs: null };
  for (const step of steps) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const found = await step(book, signal, ctx);
    if (found) return found;
    await sleep(100); // be polite to the free APIs
  }
  return null;
}
