// Column headers used for both CSV import and export — keep in sync with
// the fields BookFormModal supports. Order here is the export column order;
// import matches headers case-insensitively regardless of order.
export const CSV_COLUMNS = [
  'title',
  'author',
  'status',
  'current_page',
  'total_pages',
  'rating',
  'start_date',
  'finish_date',
  'series_name',
  'series_position',
  'format',
  'publication_year',
  'isbn',
  'genres',
  'shelves',
  'cover_url',
  'notes',
  'description',
];

const VALID_STATUSES = new Set(['wishlist', 'to_read', 'reading', 'paused', 'read', 'dnf']);

// Common synonyms other apps export under a "status"/"shelf" column, mapped
// onto our own vocabulary.
const STATUS_ALIASES = {
  finished: 'read',
  completed: 'read',
  done: 'read',
  currently_reading: 'reading',
  in_progress: 'reading',
  reading_now: 'reading',
  want_to_read: 'to_read',
  wanttoread: 'to_read',
  tbr: 'to_read',
  on_hold: 'paused',
  hold: 'paused',
  abandoned: 'dnf',
  did_not_finish: 'dnf',
};

// Resolves a status cell to one of our valid statuses, falling back to the
// dates when the column is blank or uses vocabulary we don't recognize —
// a book with a finish date shouldn't silently import as "to read".
function resolveStatus(raw, { startDate, finishDate }) {
  const key = (raw || '').toString().trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_STATUSES.has(key)) return key;
  if (STATUS_ALIASES[key]) return STATUS_ALIASES[key];
  if (finishDate) return 'read';
  if (startDate) return 'reading';
  return 'to_read';
}

function getField(row, name) {
  const key = Object.keys(row).find((k) => k.trim().toLowerCase() === name);
  return key ? row[key] : undefined;
}

function toNumberOrNull(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toTrimmedOrNull(value) {
  const trimmed = (value ?? '').toString().trim();
  return trimmed || null;
}

function toList(value) {
  if (!value) return [];
  return String(value).split(',').map((v) => v.trim()).filter(Boolean);
}

// Normalizes a date cell to the ISO format (YYYY-MM-DD) the app stores and
// its native `<input type="date">` fields require. Handles DD/MM/YYYY (and
// DD-MM-YYYY), the most common non-ISO export format; anything else is left
// as-is rather than guessed at.
function normalizeDate(value) {
  const trimmed = toTrimmedOrNull(value);
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return trimmed;
}

// Converts one parsed CSV row (object keyed by header) into a book payload
// for POST /api/books. Returns { payload } or { error } — never both, so
// callers can branch on which key is present.
export function csvRowToBookPayload(row) {
  const title = toTrimmedOrNull(getField(row, 'title'));
  if (!title) return { error: 'Missing title' };

  const startDate = normalizeDate(getField(row, 'start_date'));
  const finishDate = normalizeDate(getField(row, 'finish_date'));
  const status = resolveStatus(getField(row, 'status'), { startDate, finishDate });

  const rating = toNumberOrNull(getField(row, 'rating'));
  const totalPages = toNumberOrNull(getField(row, 'total_pages'));
  const currentPageRaw = toNumberOrNull(getField(row, 'current_page'));
  // A book imported as "read" with no current_page given should show as
  // fully read, not stuck at 0/total — only backfills when the cell was
  // blank, never overrides an explicit value (including an explicit 0).
  const currentPage = currentPageRaw ?? (status === 'read' && totalPages != null ? totalPages : 0);

  return {
    payload: {
      title,
      author: toTrimmedOrNull(getField(row, 'author')),
      status,
      current_page: currentPage,
      total_pages: totalPages,
      rating: rating && rating >= 1 && rating <= 5 ? Math.round(rating) : null,
      start_date: startDate,
      finish_date: finishDate,
      series_name: toTrimmedOrNull(getField(row, 'series_name')),
      series_position: toNumberOrNull(getField(row, 'series_position')),
      format: toTrimmedOrNull(getField(row, 'format')),
      publication_year: toNumberOrNull(getField(row, 'publication_year')),
      isbn: toTrimmedOrNull(getField(row, 'isbn')),
      genres: toList(getField(row, 'genres')),
      shelves: toList(getField(row, 'shelves')),
      cover_url: toTrimmedOrNull(getField(row, 'cover_url')),
      notes: toTrimmedOrNull(getField(row, 'notes')),
      description: toTrimmedOrNull(getField(row, 'description')),
    },
  };
}

// Converts a book (as returned by GET /api/books) into a flat CSV row.
export function bookToCsvRow(book) {
  return {
    title: book.title || '',
    author: book.author || '',
    status: book.status || '',
    current_page: book.current_page ?? '',
    total_pages: book.total_pages ?? '',
    rating: book.rating ?? '',
    start_date: book.start_date || '',
    finish_date: book.finish_date || '',
    series_name: book.series_name || '',
    series_position: book.series_position ?? '',
    format: book.format || '',
    publication_year: book.publication_year ?? '',
    isbn: book.isbn || '',
    genres: (book.genres || []).map((g) => g.name).join(', '),
    shelves: (book.shelves || []).map((s) => s.name).join(', '),
    cover_url: book.cover_url || '',
    notes: book.notes || '',
    description: book.description || '',
  };
}
