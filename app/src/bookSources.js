// Shared by the lookups that fill gaps in the library (coverSources.js,
// pageCountSources.js): fetching from Open Library and Google Books, and deciding
// whether a search result is the same book.
import { explainGoogleError, getGoogleKey, withGoogleKey } from './googleBooksKey.js';

// googleDown: Google refused us, so it's skipped for the rest of the run. failedRequests: Open Library requests that
// still failed after every retry — the modal compares it before/after each book to
// tell "no cover exists" apart from "couldn't check this one" (Open Library often
// drops connections or answers 5xx when it's busy).
export const lookupStats = { googleDown: false, googleError: null, failedRequests: 0 };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const normTitle = (t) =>
  (t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Arsène -> Arsene
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[:–—].*$/, '')
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const surnames = (author) =>
  (author || '')
    .split(';')
    .map((a) =>
      (a.trim().split(/\s+/).pop() || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z]/g, '')
    )
    .filter(Boolean);

export function authorMatches(bookAuthor, resultAuthors) {
  const want = surnames(bookAuthor);
  if (want.length === 0) return true; // nothing to compare against
  const have = (resultAuthors || []).flatMap((a) => surnames(a));
  return want.some((s) => have.includes(s));
}

// The caller's abort signal plus a per-request time limit, so one hung request
// can't stall the whole run.
function withTimeout(signal, ms) {
  const t = AbortSignal.timeout(ms);
  return signal && AbortSignal.any ? AbortSignal.any([signal, t]) : t;
}

export async function getJson(url, signal) {
  const isGoogle = url.includes('googleapis.com');
  if (isGoogle && lookupStats.googleDown) return null;
  // Open Library is slow and flaky at times (5–8 s answers, dropped connections,
  // 5xx), so network errors, 429 and 5xx are retried with a growing pause. A 404
  // or other 4xx is a real "not there" and isn't retried.
  const ATTEMPTS = 4;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1)); // 1 s, 2 s, 4 s
    try {
      const res = await fetch(isGoogle ? withGoogleKey(url) : url, { signal: withTimeout(signal, 20000) });
      // Google refusing us (no quota, or a problem with the user's key) won't
      // change during a run: switch it off and remember why.
      if (isGoogle && (res.status === 429 || res.status === 400 || res.status === 403)) {
        lookupStats.googleDown = true;
        if (getGoogleKey()) {
          let detail = '';
          try {
            detail = (await res.json())?.error?.message || '';
          } catch {
            // not JSON
          }
          lookupStats.googleError = explainGoogleError(res.status, detail);
        }
        return null;
      }
      if (res.status === 429 || res.status >= 500) continue;
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  if (!isGoogle) lookupStats.failedRequests++;
  return null;
}

// Quick reachability check before starting a long run.
// Uses a small record rather than a search (searches take 5–8 s when Open
// Library is busy), tries twice, and gives up after 15 s a go.
export async function lookupReachable() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('https://openlibrary.org/works/OL45804W.json', { signal: AbortSignal.timeout(15000) });
      if (res.ok) return true;
    } catch {
      // try again
    }
  }
  return false;
}
