import { useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../api.js';
import { resizeImageFile } from '../photo.js';
import DateInput from './DateInput.jsx';

const STATUS_OPTIONS = [
  { value: 'wishlist', label: 'Wishlist' },
  { value: 'to_read', label: 'To Read' },
  { value: 'reading', label: 'Reading' },
  { value: 'paused', label: 'Paused' },
  { value: 'read', label: 'Read' },
  { value: 'dnf', label: 'Did Not Finish' },
];

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toFormState(book, initialValues) {
  const source = book || initialValues || {};
  return {
    title: source.title || '',
    author: source.author || '',
    total_pages: source.total_pages ?? '',
    current_page: source.current_page ?? 0,
    status: source.status || 'to_read',
    rating: source.rating ?? '',
    start_date: source.start_date || '',
    finish_date: source.finish_date || '',
    cover_url: source.cover_url || '',
    notes: source.notes || '',
    description: source.description || '',
    series_name: source.series_name || '',
    series_position: source.series_position ?? '',
    format: source.format || '',
    publication_year: source.publication_year ?? '',
    isbn: source.isbn || '',
    genres: source.genres?.map((g) => g.name).join(', ') || '',
    shelves: source.shelves?.map((s) => s.name).join(', ') || '',
  };
}

// ISBNs are stored as bare digits (what lookups and the duplicate check compare), so
// spaces and hyphens typed or pasted into the field are dropped.
const cleanIsbn = (value) => (value || '').replace(/[\s-]/g, '').toUpperCase();
const isValidIsbn = (value) => /^(\d{9}[\dX]|\d{13})$/.test(value);

export default function BookFormModal({
  book,
  initialValues,
  genreOptions = [],
  shelfOptions = [],
  seriesOptions = [],
  formatOptions = [],
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(toFormState(book, initialValues));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [duplicateMatch, setDuplicateMatch] = useState(null);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const fileInputRef = useRef(null);
  const isEdit = Boolean(book);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handlePhotoSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again later
    if (!file) return;
    setPhotoError(null);
    try {
      const dataUrl = await resizeImageFile(file);
      setCapturedPhoto(dataUrl);
    } catch (err) {
      setPhotoError(err.message);
    }
  }

  // What a blank finish date means for a finished/abandoned book. When the book
  // becomes Read/DNF in this save it means today — the same default the one-tap
  // Finished button uses, so it doesn't silently drop out of the monthly stats,
  // the calendar and the yearly goal. When it already was Read/DNF, blank means
  // "date unknown" and stays blank: editing the genre of an old import must not
  // stamp it as finished today.
  function defaultFinishDate() {
    const statusUnchanged = isEdit && book.status === form.status;
    return statusUnchanged ? null : todayISO();
  }

  function buildPayload() {
    return {
      title: form.title.trim(),
      author: form.author.trim() || null,
      total_pages: form.total_pages ? Number(form.total_pages) : null,
      current_page: form.current_page ? Number(form.current_page) : 0,
      status: form.status,
      rating: form.rating ? Number(form.rating) : null,
      start_date: form.start_date || null,
      // Only finished/abandoned books keep a finish date — switching a book back to
      // reading/paused/to-read must not leave the old one behind.
      finish_date: form.status === 'read' || form.status === 'dnf' ? form.finish_date || defaultFinishDate() : null,
      cover_url: form.cover_url.trim() || null,
      notes: form.notes.trim() || null,
      description: form.description.trim() || null,
      series_name: form.series_name.trim() || null,
      series_position: form.series_position ? Number(form.series_position) : null,
      format: form.format.trim() || null,
      publication_year: form.publication_year ? Number(form.publication_year) : null,
      isbn: cleanIsbn(form.isbn) || null,
      genres: form.genres.split(',').map((g) => g.trim()).filter(Boolean),
      shelves: form.shelves.split(',').map((s) => s.trim()).filter(Boolean),
    };
  }

  async function doSave() {
    setSaving(true);
    setError(null);
    try {
      const payload = buildPayload();
      // A book saved as Read counts as fully read, so back-dated books (added
      // after the fact with chosen start/finish dates) don't sit at 0%.
      if (payload.status === 'read' && payload.total_pages && payload.current_page < payload.total_pages) {
        payload.current_page = payload.total_pages;
      }
      let saved = isEdit ? await api.updateBook(book.id, payload) : await api.createBook(payload);
      // Stats' pages-read figures are sums over reading_log, so a book saved
      // as Read needs its pages logged too (dated at the finish date) or it
      // counts as a finished book with zero pages. Only the shortfall is
      // logged, so editing an already-logged book never double-counts. When
      // editing, `book.readingLog` is only present if we came from BookDetail.
      // Only when the book is NEWLY becoming read (a new book, or an edit that changes its
      // status to read): re-saving an already-read book after, say, correcting its total
      // pages must not invent a reading-history entry.
      if (payload.status === 'read' && payload.total_pages && (!isEdit || (book.status !== 'read' && Array.isArray(book.readingLog)))) {
        const logged = isEdit ? book.readingLog.reduce((sum, e) => sum + e.pages_read, 0) : 0;
        const missing = payload.total_pages - logged;
        if (missing > 0) {
          try {
            await api.backfillLogEntry(saved.id, {
              pages_read: missing,
              date: payload.finish_date || payload.start_date || undefined,
              current_page_after: payload.total_pages,
            });
          } catch {
            // The book saved fine; a missing log row only affects pages-read stats.
          }
        }
      }
      // A reading/paused book whose page moved forward in this form gets those
      // pages logged (dated today), like Update page does — otherwise they never
      // reach Stats or the pace estimate. A book that hadn't been started
      // counts from page 0, whatever page an older build left on it.
      if (payload.status === 'reading' || payload.status === 'paused') {
        const wasStarted = isEdit && book.status !== 'to_read' && book.status !== 'wishlist';
        const before = wasStarted ? book.current_page || 0 : 0;
        const gained = payload.current_page - before;
        if (gained > 0) {
          try {
            await api.backfillLogEntry(saved.id, {
              pages_read: gained,
              date: todayISO(),
              current_page_after: payload.current_page,
            });
          } catch {
            // The book saved fine; a missing log row only affects pages-read stats.
          }
        }
      }
      if (capturedPhoto) {
        try {
          saved = await api.uploadCoverPhoto(saved.id, capturedPhoto);
        } catch {
          // The book itself saved fine — don't block on a failed photo upload,
          // the cover can always be retried from Edit.
        }
      }
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      setError('Title is required');
      return;
    }
    if (cleanIsbn(form.isbn) && !isValidIsbn(cleanIsbn(form.isbn))) {
      setError('An ISBN has 10 or 13 digits (the last of a 10-digit one can be X)');
      return;
    }
    // Only a read/DNF book keeps a finish date (buildPayload saves null
    // otherwise), so a leftover hidden one mustn't block saving a book that's
    // being read (2026-12-06: a stale 15/10 finish date stopped a reading
    // book's start date being moved to 05/12).
    const keepsFinish = form.status === 'read' || form.status === 'dnf';
    if (keepsFinish && form.start_date && form.finish_date && form.finish_date < form.start_date) {
      setError("The finish date can't be before the start date");
      return;
    }
    setCheckingDuplicate(true);
    setError(null);
    try {
      const { match } = await api.checkDuplicateBook({
        isbn: cleanIsbn(form.isbn),
        title: form.title.trim(),
        author: form.author.trim(),
        excludeId: book?.id,
      });
      if (match) {
        setDuplicateMatch(match);
        return;
      }
    } catch {
      // Duplicate check failing shouldn't block adding the book — fall through to save.
    } finally {
      setCheckingDuplicate(false);
    }
    await doSave();
  }

  // The form is deliberately short: the fields you almost always fill in sit
  // up front, the status-dependent ones appear only when they mean something
  // (no finish date for a wishlist book), and everything else lives behind
  // "More details". Hidden fields keep their values — they're still saved.
  const inProgress = form.status === 'reading' || form.status === 'paused';
  const isFinished = form.status === 'read' || form.status === 'dnf';
  const detailsFilled = [
    form.description, form.series_name, form.format, form.publication_year, form.isbn,
    form.genres, form.shelves, form.cover_url, form.notes, capturedPhoto,
  ].filter(Boolean).length;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-tall" onClick={(e) => e.stopPropagation()}>
        <h2>{isEdit ? 'Edit Book' : 'Add a Book'}</h2>
        <form onSubmit={handleSubmit}>
          <div className="modal-scroll">
          <div className="field">
            <label htmlFor="title">Title</label>
            <input
              id="title"
              className="input"
              value={form.title}
              onChange={(e) => update('title', e.target.value)}
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="author">Author</label>
            <input
              id="author"
              className="input"
              value={form.author}
              onChange={(e) => update('author', e.target.value)}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="status">Shelf status</label>
              <select
                id="status"
                className="select"
                value={form.status}
                onChange={(e) => update('status', e.target.value)}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="total_pages">Total pages</label>
              <input
                id="total_pages"
                type="number"
                min="0"
                className="input"
                value={form.total_pages}
                onChange={(e) => update('total_pages', e.target.value)}
              />
            </div>
          </div>

          {inProgress && (
            <div className="field-row field-row-stack">
              <div className="field">
                <label htmlFor="current_page">Current page</label>
                <input
                  id="current_page"
                  type="number"
                  min="0"
                  className="input"
                  value={form.current_page}
                  onChange={(e) => update('current_page', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="start_date">Start date</label>
                <DateInput id="start_date" value={form.start_date} onChange={(value) => update('start_date', value)} />
              </div>
            </div>
          )}

          {isFinished && (
            <>
              <div className="field-row field-row-stack">
                <div className="field">
                  <label htmlFor="start_date">Start date</label>
                  <DateInput id="start_date" value={form.start_date} onChange={(value) => update('start_date', value)} />
                </div>
                <div className="field">
                  <label htmlFor="finish_date">Finish date</label>
                  <DateInput id="finish_date" value={form.finish_date} onChange={(value) => update('finish_date', value)} />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="rating">Rating</label>
                  <select
                    id="rating"
                    className="select"
                    value={form.rating}
                    onChange={(e) => update('rating', e.target.value)}
                  >
                    <option value="">No rating</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {'★'.repeat(n)}
                      </option>
                    ))}
                  </select>
                </div>
                {form.status === 'dnf' && (
                  <div className="field">
                    <label htmlFor="current_page">Stopped at page</label>
                    <input
                      id="current_page"
                      type="number"
                      min="0"
                      className="input"
                      value={form.current_page}
                      onChange={(e) => update('current_page', e.target.value)}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="button"
            className="section-toggle form-more-toggle"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
          >
            <span>
              More details{' '}
              <span className="section-toggle-count">
                {detailsFilled > 0 ? `(${detailsFilled} filled in)` : '(series, genres, cover, notes…)'}
              </span>
            </span>
            {moreOpen ? <ChevronUp size={18} strokeWidth={2.5} /> : <ChevronDown size={18} strokeWidth={2.5} />}
          </button>

          {moreOpen && (
            <>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="series_name">Series</label>
                  <input
                    id="series_name"
                    className="input"
                    list="series-options"
                    value={form.series_name}
                    onChange={(e) => update('series_name', e.target.value)}
                    placeholder="The Wheel of Time"
                  />
                  <datalist id="series-options">
                    {seriesOptions.map((s) => (
                      <option key={s.name} value={s.name} />
                    ))}
                  </datalist>
                </div>
                <div className="field">
                  <label htmlFor="series_position"># in series</label>
                  <input
                    id="series_position"
                    type="number"
                    min="0"
                    step="0.5"
                    className="input"
                    value={form.series_position}
                    onChange={(e) => update('series_position', e.target.value)}
                    placeholder="1"
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="format">Format</label>
                  <input
                    id="format"
                    className="input"
                    list="format-options"
                    value={form.format}
                    onChange={(e) => update('format', e.target.value)}
                    placeholder="Physical, Ebook, Audiobook"
                  />
                  <datalist id="format-options">
                    {formatOptions.map((f) => (
                      <option key={f.name} value={f.name} />
                    ))}
                  </datalist>
                </div>
                <div className="field">
                  <label htmlFor="publication_year">First published</label>
                  <input
                    id="publication_year"
                    type="number"
                    min="0"
                    className="input"
                    value={form.publication_year}
                    onChange={(e) => update('publication_year', e.target.value)}
                    placeholder="1965"
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="isbn">ISBN</label>
                <input
                  id="isbn"
                  className="input"
                  inputMode="text"
                  autoComplete="off"
                  value={form.isbn}
                  onChange={(e) => update('isbn', e.target.value)}
                  placeholder="978-0-14-143951-8 (10 or 13 digits)"
                />
              </div>

              <div className="field">
                <label htmlFor="genres">Genres (comma separated)</label>
                <input
                  id="genres"
                  className="input"
                  list="genre-options"
                  value={form.genres}
                  onChange={(e) => update('genres', e.target.value)}
                  placeholder="Fantasy, Sci-Fi"
                />
                <datalist id="genre-options">
                  {genreOptions.map((g) => (
                    <option key={g.id} value={g.name} />
                  ))}
                </datalist>
              </div>

              <div className="field">
                <label htmlFor="shelves">Custom shelves (comma separated)</label>
                <input
                  id="shelves"
                  className="input"
                  list="shelf-options"
                  value={form.shelves}
                  onChange={(e) => update('shelves', e.target.value)}
                  placeholder="Owned, Favourites"
                />
                <datalist id="shelf-options">
                  {shelfOptions.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="field">
                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  className="input"
                  rows={4}
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                  placeholder="What's it about? Auto-filled when found via search or ISBN."
                />
              </div>

              <div className="field">
                <label htmlFor="cover_url">Cover image URL</label>
                <input
                  id="cover_url"
                  className="input"
                  value={form.cover_url}
                  onChange={(e) => update('cover_url', e.target.value)}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoSelected}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera size={14} strokeWidth={2} />
                    {capturedPhoto ? 'Retake photo' : 'Take photo'}
                  </button>
                  {capturedPhoto && (
                    <>
                      <img
                        src={capturedPhoto}
                        alt=""
                        style={{ width: 32, height: 48, objectFit: 'cover', borderRadius: 4 }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setCapturedPhoto(null)}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
                {capturedPhoto && (
                  <p className="empty-hint" style={{ marginTop: 6, marginBottom: 0 }}>
                    A photo you just took will be used instead of the URL above.
                  </p>
                )}
                {photoError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: 6 }}>{photoError}</p>}
              </div>

              <div className="field">
                <label htmlFor="notes">Notes</label>
                <textarea
                  id="notes"
                  className="input"
                  rows={3}
                  value={form.notes}
                  onChange={(e) => update('notes', e.target.value)}
                />
              </div>
            </>
          )}

          {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

          {duplicateMatch && (
            <div
              style={{
                background: 'var(--accent-soft)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 12,
                marginTop: 4,
                fontSize: '0.85rem',
              }}
            >
              <strong>You may already have this book</strong>
              <p style={{ margin: '4px 0 0' }}>
                "{duplicateMatch.title}"{duplicateMatch.author ? ` by ${duplicateMatch.author}` : ''} is already on your{' '}
                {STATUS_OPTIONS.find((o) => o.value === duplicateMatch.status)?.label || duplicateMatch.status} shelf.
              </p>
            </div>
          )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            {duplicateMatch ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setDuplicateMatch(null)}>
                  Go back
                </button>
                <button type="button" className="btn" onClick={doSave} disabled={saving}>
                  {saving ? 'Saving…' : 'Add Anyway'}
                </button>
              </>
            ) : (
              <button type="submit" className="btn" disabled={saving || checkingDuplicate}>
                {checkingDuplicate ? 'Checking…' : saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Book'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
