import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

// "Apply data fixes": merges corrections from a small JSON file into the library
// WITHOUT replacing anything (a restore is all-or-nothing and would wipe whatever
// has been added since the file was made). Built when the phone's library turned out
// to have been exported before the first-published-year and description edits, so
// those edits needed carrying across without losing 51 newer books and all the
// series/format work done since.
//
// File shape: { type: 'reading-tracker-fixes', years: [{title, author, from, to}],
//               descriptions: [{title, author, text}],
//               series: [{title, author, name, position, from?}],
//               isbns: [{title, author, isbn}] }   (any section optional)
// Rules — each is a guard against overwriting something the user did themselves:
//  * a book is matched by normalised title (a "(Series, Book N)" suffix ignored) plus
//    the first author's surname, and only if that matches exactly ONE book;
//  * a year changes only if the book's year is still exactly `from` (blank counts as
//    null) — a different year means it was edited since and is left alone;
//  * a description is filled in only when the book has none;
//  * a series (added 2026-10-25, for the Goodreads import) is set only when the book
//    has no series; if it already has the same series name (ignoring case and
//    straight/curly apostrophes) but no number, just the number is filled in. With a
//    `from`, an existing number in the same series is changed only while it is still
//    exactly `from` (same guard as years) — used to renumber the Poirot books;
//  * an ISBN (also 2026-10-25) is filled in only when the book has none, and never
//    when another book already has that ISBN (the duplicate check matches on it).
const normTitle = (t) => (t || '').toLowerCase().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[^a-z0-9]+/g, '');
const surname = (a) => ((a || '').split(';')[0].trim().split(/\s+/).pop() || '').toLowerCase().replace(/[^a-z]/g, '');
const keyOf = (title, author) => `${normTitle(title)}|${surname(author)}`;
const sameSeries = (a, b) => (a || '').toLowerCase().replace(/[’']/g, "'").trim() === (b || '').toLowerCase().replace(/[’']/g, "'").trim();

export function describeFixes(patch) {
  if (!patch || patch.type !== 'reading-tracker-fixes') return null;
  return {
    years: patch.years?.length || 0,
    descriptions: patch.descriptions?.length || 0,
    series: patch.series?.length || 0,
    isbns: patch.isbns?.length || 0,
  };
}

export async function applyDataFixes(patch) {
  if (!patch || patch.type !== 'reading-tracker-fixes') {
    throw new LocalApiError(400, "This file doesn't look like a Reading Tracker fixes file.");
  }
  const db = await ensureLocalDb();
  const index = new Map();
  for (const b of db
    .prepare('SELECT id, title, author, publication_year, description, series_name, series_position, isbn FROM books')
    .all()) {
    const k = keyOf(b.title, b.author);
    index.set(k, [...(index.get(k) || []), b]);
  }
  const unique = (title, author) => {
    const found = index.get(keyOf(title, author)) || [];
    return found.length === 1 ? found[0] : null;
  };

  const result = {
    years: { applied: 0, alreadyCorrect: 0, editedSince: 0, notFound: 0 },
    descriptions: { applied: 0, alreadyHad: 0, notFound: 0 },
    series: { applied: 0, alreadyHad: 0, notFound: 0 },
    isbns: { applied: 0, alreadyHad: 0, usedByAnother: 0, notFound: 0 },
  };

  db.exec('BEGIN');
  try {
    for (const fix of patch.years || []) {
      const book = unique(fix.title, fix.author);
      if (!book) {
        result.years.notFound++;
      } else if ((book.publication_year ?? null) === (fix.from ?? null)) {
        db.prepare('UPDATE books SET publication_year = ? WHERE id = ?').run(fix.to, book.id);
        result.years.applied++;
      } else if (book.publication_year === fix.to) {
        result.years.alreadyCorrect++;
      } else {
        result.years.editedSince++;
      }
    }
    for (const fix of patch.descriptions || []) {
      const book = unique(fix.title, fix.author);
      if (!book) {
        result.descriptions.notFound++;
      } else if (!book.description) {
        db.prepare('UPDATE books SET description = ? WHERE id = ?').run(fix.text, book.id);
        result.descriptions.applied++;
      } else {
        result.descriptions.alreadyHad++;
      }
    }
    for (const fix of patch.series || []) {
      const book = unique(fix.title, fix.author);
      if (!book) {
        result.series.notFound++;
      } else if (!book.series_name) {
        db.prepare('UPDATE books SET series_name = ?, series_position = ? WHERE id = ?').run(
          fix.name,
          fix.position ?? null,
          book.id
        );
        result.series.applied++;
      } else if (
        sameSeries(book.series_name, fix.name) &&
        fix.position != null &&
        (book.series_position == null || (fix.from !== undefined && book.series_position === fix.from))
      ) {
        db.prepare('UPDATE books SET series_position = ? WHERE id = ?').run(fix.position, book.id);
        result.series.applied++;
      } else {
        result.series.alreadyHad++;
      }
    }
    for (const fix of patch.isbns || []) {
      const book = unique(fix.title, fix.author);
      const isbn = String(fix.isbn || '').replace(/[^0-9X]/gi, '').toUpperCase();
      if (!book || !isbn) {
        result.isbns.notFound++;
      } else if (book.isbn) {
        result.isbns.alreadyHad++;
      } else if (db.prepare('SELECT 1 FROM books WHERE isbn = ? AND id != ?').get(isbn, book.id)) {
        result.isbns.usedByAnother++;
      } else {
        db.prepare('UPDATE books SET isbn = ? WHERE id = ?').run(isbn, book.id);
        book.isbn = isbn;
        result.isbns.applied++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw new LocalApiError(400, `Couldn't apply the fixes: ${err.message}`);
  }
  return result;
}
