// Client-side port of server/routes/books.js — same SQL, same business
// rules (status auto-transition, append-only reading_log, etc.), running
// against the local sql.js database instead of Express+node:sqlite. See
// client/src/localdb/index.js for when this is used instead of the real API.
import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

const DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/;

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getOrCreateGenre(db, name) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').run(trimmed);
  return db.prepare('SELECT id FROM genres WHERE name = ?').get(trimmed).id;
}

function getOrCreateShelf(db, name) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  db.prepare('INSERT OR IGNORE INTO shelves (name) VALUES (?)').run(trimmed);
  return db.prepare('SELECT id FROM shelves WHERE name = ?').get(trimmed).id;
}

function attachRelations(db, book) {
  const genres = db
    .prepare(
      `SELECT g.id, g.name FROM genres g
       JOIN book_genres bg ON bg.genre_id = g.id
       WHERE bg.book_id = ? ORDER BY g.name`
    )
    .all(book.id);
  const shelves = db
    .prepare(
      `SELECT s.id, s.name FROM shelves s
       JOIN book_shelves bs ON bs.shelf_id = s.id
       WHERE bs.book_id = ? ORDER BY s.name`
    )
    .all(book.id);
  const purchases = db
    .prepare('SELECT * FROM purchases WHERE book_id = ? ORDER BY date ASC, id ASC')
    .all(book.id);
  return { ...book, genres, shelves, purchases };
}

function setGenres(db, bookId, genreNames = []) {
  db.prepare('DELETE FROM book_genres WHERE book_id = ?').run(bookId);
  for (const name of genreNames) {
    const genreId = getOrCreateGenre(db, name);
    if (genreId) {
      db.prepare('INSERT OR IGNORE INTO book_genres (book_id, genre_id) VALUES (?, ?)').run(bookId, genreId);
    }
  }
}

function setShelves(db, bookId, shelfNames = []) {
  db.prepare('DELETE FROM book_shelves WHERE book_id = ?').run(bookId);
  for (const name of shelfNames) {
    const shelfId = getOrCreateShelf(db, name);
    if (shelfId) {
      db.prepare('INSERT OR IGNORE INTO book_shelves (book_id, shelf_id) VALUES (?, ?)').run(bookId, shelfId);
    }
  }
}

// Drops values a book's status says it can't have, on every write (create and
// update). Only read/DNF books have a finish date: a hidden stale one blocked
// the edit form (2026-12-06). A book that hasn't been started (To Read /
// Wishlist) has no page or start date: leftovers were reused by Start reading
// and as the baseline for the next page update (2026-12-08). createBook needs
// this too, or a CSV row (e.g. status to-read with a page or dates) brings the
// same leftovers back.
function clearLeftovers(book) {
  const out = { ...book };
  if (out.status !== 'read' && out.status !== 'dnf') out.finish_date = null;
  if (out.status === 'to_read' || out.status === 'wishlist') {
    out.current_page = 0;
    out.start_date = null;
  }
  return out;
}

// Special value for listBooks' genre filter: books that have no genre at all.
export const NO_GENRE = '__none__';

export async function listBooks(query = {}) {
  const db = await ensureLocalDb();
  const { status, genre, shelf, series, format, owned, search } = query;
  let sql = 'SELECT DISTINCT b.* FROM books b';
  const clauses = [];
  const params = [];

  if (genre === NO_GENRE) {
    clauses.push('NOT EXISTS (SELECT 1 FROM book_genres nbg WHERE nbg.book_id = b.id)');
  } else if (genre) {
    sql += ' JOIN book_genres bg ON bg.book_id = b.id JOIN genres g ON g.id = bg.genre_id';
    clauses.push('g.name = ?');
    params.push(genre);
  }
  if (shelf) {
    sql += ' JOIN book_shelves bs ON bs.book_id = b.id JOIN shelves s ON s.id = bs.shelf_id';
    clauses.push('s.name = ?');
    params.push(shelf);
  }
  if (owned === 'true' || owned === true) {
    sql += ' JOIN purchases pu ON pu.book_id = b.id';
  }
  if (status) {
    clauses.push('b.status = ?');
    params.push(status);
  }
  if (series) {
    clauses.push('b.series_name = ?');
    params.push(series);
  }
  if (format) {
    clauses.push('b.format = ?');
    params.push(format);
  }
  if (search) {
    // Escape LIKE's own wildcards so searching "50%" or "a_b" finds those characters
    // instead of matching nearly everything.
    const like = `%${String(search).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    clauses.push("(b.title LIKE ? ESCAPE '\\' OR b.author LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }
  if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
  sql += series
    ? ' ORDER BY b.series_position IS NULL, b.series_position ASC, b.title ASC'
    : ' ORDER BY b.created_at DESC';

  const books = db.prepare(sql).all(...params);
  return books.map((b) => attachRelations(db, b));
}

export async function checkDuplicateBook(query = {}) {
  const db = await ensureLocalDb();
  const { isbn, title, author, excludeId } = query;
  let match = null;

  if (isbn) {
    match = db
      .prepare('SELECT * FROM books WHERE isbn = ? AND (? IS NULL OR id != ?)')
      .get(isbn, excludeId || null, excludeId || null);
  }
  if (!match && title) {
    match = db
      .prepare(
        `SELECT * FROM books
         WHERE LOWER(title) = LOWER(?)
           AND LOWER(COALESCE(author, '')) = LOWER(COALESCE(?, ''))
           AND (? IS NULL OR id != ?)`
      )
      .get(title, author || null, excludeId || null, excludeId || null);
  }

  return { match: match ? attachRelations(db, match) : null };
}

export async function getBook(id) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');
  const log = db.prepare('SELECT * FROM reading_log WHERE book_id = ? ORDER BY date ASC, id ASC').all(id);
  const readHistory = db
    .prepare('SELECT * FROM read_history WHERE book_id = ? ORDER BY finish_date ASC, id ASC')
    .all(id);
  return { ...attachRelations(db, book), readingLog: log, readHistory };
}

export async function createBook(body = {}) {
  const db = await ensureLocalDb();
  const {
    title,
    author = null,
    total_pages = null,
    current_page = 0,
    status = 'to_read',
    rating = null,
    start_date = null,
    finish_date = null,
    cover_url = null,
    notes = null,
    description = null,
    series_name = null,
    series_position = null,
    format = null,
    publication_year = null,
    isbn = null,
    genres = [],
    shelves = [],
  } = clearLeftovers({ ...body, status: body.status || 'to_read' });

  if (!title || !title.trim()) {
    throw new LocalApiError(400, 'Title is required');
  }

  const result = db
    .prepare(
      `INSERT INTO books
        (title, author, total_pages, current_page, status, rating, start_date, finish_date, cover_url, notes, description, series_name, series_position, format, publication_year, isbn)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title.trim(),
      author,
      total_pages,
      current_page,
      status,
      rating,
      start_date,
      finish_date,
      cover_url,
      notes,
      description,
      series_name && series_name.trim() ? series_name.trim() : null,
      series_position,
      format && format.trim() ? format.trim() : null,
      publication_year,
      isbn
    );

  const bookId = result.lastInsertRowid;
  setGenres(db, bookId, genres);
  setShelves(db, bookId, shelves);

  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
  return attachRelations(db, book);
}

export async function reorderBooks(body = {}) {
  const db = await ensureLocalDb();
  const { ids } = body;
  if (!Array.isArray(ids)) throw new LocalApiError(400, 'ids array is required');

  const setPriority = db.prepare('UPDATE books SET priority = ? WHERE id = ?');
  ids.forEach((id, index) => setPriority.run(index, id));

  return { ok: true };
}

export async function updateBook(id, body = {}) {
  const db = await ensureLocalDb();
  const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!existing) throw new LocalApiError(404, 'Book not found');

  const merged = clearLeftovers({ ...existing, ...body });
  const seriesName =
    merged.series_name && String(merged.series_name).trim() ? String(merged.series_name).trim() : null;
  const format = merged.format && String(merged.format).trim() ? String(merged.format).trim() : null;
  db.prepare(
    `UPDATE books SET
      title = ?, author = ?, total_pages = ?, current_page = ?, status = ?,
      rating = ?, start_date = ?, finish_date = ?, cover_url = ?, notes = ?, description = ?,
      series_name = ?, series_position = ?, format = ?, publication_year = ?, isbn = ?
     WHERE id = ?`
  ).run(
    merged.title,
    merged.author,
    merged.total_pages,
    merged.current_page,
    merged.status,
    merged.rating,
    merged.start_date,
    merged.finish_date,
    merged.cover_url,
    merged.notes,
    merged.description,
    seriesName,
    merged.series_position,
    format,
    merged.publication_year,
    merged.isbn,
    id
  );

  if (body.genres) setGenres(db, id, body.genres);
  if (body.shelves) setShelves(db, id, body.shelves);

  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  return attachRelations(db, book);
}

export async function deleteBook(id) {
  const db = await ensureLocalDb();
  const result = db.prepare('DELETE FROM books WHERE id = ?').run(id);
  if (result.changes === 0) throw new LocalApiError(404, 'Book not found');
  return null;
}

export async function logReading(id, body = {}) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');

  const { pages_read, date = todayLocal() } = body;
  const pagesRead = Number(pages_read);
  if (!pagesRead || pagesRead <= 0) {
    throw new LocalApiError(400, 'pages_read must be a positive number');
  }

  // A To Read/Wishlist book hasn't been started, so its pages count from 0
  // even if an older build left a page number behind.
  const notStarted = book.status === 'to_read' || book.status === 'wishlist';
  const fromPage = notStarted ? 0 : book.current_page;
  const newCurrentPage = Math.min(fromPage + pagesRead, book.total_pages || fromPage + pagesRead);

  db.prepare(
    'INSERT INTO reading_log (book_id, date, pages_read, current_page_after) VALUES (?, ?, ?, ?)'
  ).run(book.id, date, pagesRead, newCurrentPage);

  let status = book.status;
  let startDate = book.start_date;
  let finishDate = book.finish_date;

  if (status === 'to_read' || status === 'wishlist' || status === 'paused') {
    startDate = notStarted ? date : startDate || date;
    status = 'reading';
  }
  if (book.total_pages && newCurrentPage >= book.total_pages) {
    status = 'read';
    finishDate = finishDate || date;
  }

  db.prepare('UPDATE books SET current_page = ?, status = ?, start_date = ?, finish_date = ? WHERE id = ?').run(
    newCurrentPage,
    status,
    startDate,
    finishDate,
    book.id
  );

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(book.id);
  return attachRelations(db, updated);
}

export async function backfillLogEntry(id, body = {}) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');

  const { pages_read, date = todayLocal(), current_page_after = null } = body;
  const pagesRead = Number(pages_read);
  if (!pagesRead || pagesRead <= 0) {
    throw new LocalApiError(400, 'pages_read must be a positive number');
  }

  db.prepare(
    'INSERT INTO reading_log (book_id, date, pages_read, current_page_after) VALUES (?, ?, ?, ?)'
  ).run(book.id, date, pagesRead, current_page_after);

  return { ok: true };
}

// Finished past read-throughs (read_history rows that weren't DNFs), each as
// its book with that read's dates and rating, for the Stats month calendar —
// a re-read book's earlier finish still shows on the day it was finished.
export async function listPastReads() {
  const db = await ensureLocalDb();
  return db
    .prepare(
      `SELECT b.id, b.title, b.author, b.cover_url, h.start_date, h.finish_date, h.rating
       FROM read_history h JOIN books b ON b.id = h.book_id
       WHERE COALESCE(h.status, 'read') = 'read' AND h.finish_date IS NOT NULL`
    )
    .all();
}

export async function rereadBook(id) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');
  if (book.status !== 'read' && book.status !== 'dnf') {
    throw new LocalApiError(400, 'Only finished or DNF books can be re-read');
  }

  db.prepare(
    'INSERT INTO read_history (book_id, start_date, finish_date, rating, status) VALUES (?, ?, ?, ?, ?)'
  ).run(book.id, book.start_date, book.finish_date, book.rating, book.status);

  const startDate = todayLocal();
  db.prepare(
    `UPDATE books SET
      current_page = 0, status = 'reading', start_date = ?, finish_date = NULL,
      rating = NULL, times_read = times_read + 1
     WHERE id = ?`
  ).run(startDate, book.id);

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(book.id);
  return attachRelations(db, updated);
}

export async function logPurchase(id, body = {}) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');

  const { date = todayLocal(), source = null, price } = body;
  const priceNum = Number(price);
  if (!Number.isFinite(priceNum) || priceNum < 0) {
    throw new LocalApiError(400, 'price must be a non-negative number');
  }

  db.prepare('INSERT INTO purchases (book_id, date, source, price) VALUES (?, ?, ?, ?)').run(
    book.id,
    date,
    source && source.trim() ? source.trim() : null,
    priceNum
  );

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(book.id);
  return attachRelations(db, updated);
}

// Server mode saves camera photos as files under server/data/covers and
// stores a /covers/<name> URL. There's no server filesystem here, so the
// data URL itself is stored directly as cover_url — the browser renders a
// data: URL exactly like any other image src, no separate serving step
// needed.
export async function uploadCoverPhoto(id, body = {}) {
  const db = await ensureLocalDb();
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) throw new LocalApiError(404, 'Book not found');

  const { image } = body;
  const match = typeof image === 'string' && image.match(DATA_URL_RE);
  if (!match) {
    throw new LocalApiError(400, 'image must be a jpeg/png/webp data URL');
  }

  db.prepare('UPDATE books SET cover_url = ? WHERE id = ?').run(image, book.id);

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(book.id);
  return attachRelations(db, updated);
}
