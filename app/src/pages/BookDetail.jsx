import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, ChevronUp, MoreHorizontal, Pause, Pencil, Play, RotateCcw, Trash2, Undo2, Wallet, X } from 'lucide-react';
import { api } from '../api.js';
import { getCurrencySymbol } from '../currency.js';
import { daysTaken, formatDate } from '../dates.js';
import { startReadingPatch } from '../startDate.js';
import BookFormModal from '../components/BookFormModal.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import ShelfRow from '../components/ShelfRow.jsx';
import { useToast } from '../useToast.jsx';
import { estimateFinish } from '../paceEstimate.js';
import { plainDescription } from '../plainDescription.js';
import BookCover from '../components/BookCover.jsx';
import { groupBackLabel } from '../bookGroups.js';

const STATUS_LABEL = {
  wishlist: 'Wishlist',
  to_read: 'To Read',
  reading: 'Reading',
  paused: 'Paused',
  read: 'Read',
  dnf: 'Did Not Finish',
};

// The pages that link into BookDetail (Home, every shelf, Wishlist,
// Purchased) pass their own path via navigate(..., { state:
// { from } }) so "back" returns to wherever the book was actually opened
// from, instead of a single hardcoded destination. Falls back to Shelves for
// direct links/refreshes, where location.state isn't available.
function backTarget(fromPath) {
  if (!fromPath) return { path: '/shelves', label: 'Shelves' };
  if (fromPath === '/') return { path: '/', label: 'Home' };
  if (fromPath === '/stats') return { path: '/stats', label: 'Stats' };
  if (fromPath === '/settings') return { path: '/settings', label: 'Settings' };
  if (fromPath.startsWith('/series/')) {
    // fromPath is the still-URL-encoded pathname, so it round-trips as-is.
    return { path: fromPath, label: decodeURIComponent(fromPath.slice('/series/'.length)) };
  }
  if (fromPath.startsWith('/authors/')) {
    return { path: fromPath, label: decodeURIComponent(fromPath.slice('/authors/'.length)) };
  }
  if (fromPath.startsWith('/genres/')) {
    return { path: fromPath, label: decodeURIComponent(fromPath.slice('/genres/'.length)) };
  }
  if (fromPath.startsWith('/ratings/') || fromPath.startsWith('/decades/')) {
    return { path: fromPath, label: groupBackLabel(fromPath) };
  }
  if (fromPath === '/wishlist') return { path: '/wishlist', label: 'Wishlist' };
  if (fromPath === '/purchased') return { path: '/purchased', label: 'Purchased Books' };
  if (fromPath.startsWith('/shelves/')) {
    const status = fromPath.split('/').pop();
    return { path: fromPath, label: STATUS_LABEL[status] || 'Shelves' };
  }
  return { path: '/shelves', label: 'Shelves' };
}

// Local calendar date, not toISOString (which is UTC and can be off by a
// day from the user's actual "today" in non-UTC timezones).
function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Reading history shows one row per day: several sessions on the same day are
// combined (pages summed, "up to" = where the last session ended). Display only —
// reading_log keeps one row per session. Expects the log in date, id order, as
// getBook returns it.
function groupLogByDay(log) {
  const days = [];
  for (const entry of log || []) {
    const day = days[days.length - 1];
    if (day && day.date === entry.date) {
      day.entries.push(entry);
      day.pages += entry.pages_read;
      if (entry.current_page_after) day.upTo = entry.current_page_after;
    } else {
      days.push({ date: entry.date, entries: [entry], pages: entry.pages_read, upTo: entry.current_page_after || null });
    }
  }
  return days;
}

export default function BookDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const back = backTarget(location.state?.from);
  const [book, setBook] = useState(null);
  const [genres, setGenres] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [series, setSeries] = useState([]);
  const [formats, setFormats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showEdit, setShowEdit] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [pagesInput, setPagesInput] = useState('');
  const [logDate, setLogDate] = useState(todayLocal());
  const [logging, setLogging] = useState(false);
  const [logError, setLogError] = useState(null);
  const [rereading, setRereading] = useState(false);
  const [ratingSaving, setRatingSaving] = useState(false);
  const [hoverRating, setHoverRating] = useState(0);
  const [descExpanded, setDescExpanded] = useState(false);
  // Collapsed by default: a book logged day-by-day can have dozens of rows.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // The purchase form stays tucked behind a row until wanted; the progress form is always shown.
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseDate, setPurchaseDate] = useState(todayLocal());
  const [purchaseSource, setPurchaseSource] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState(null);
  const [toast, flash] = useToast();

  // Re-fetches the book without unmounting the page: every action (rating,
  // pausing, logging pages…) calls this, and flipping `loading` back on here
  // used to swap the whole page for a spinner and reset the scroll position.
  // The spinner is now only for a book's first load (see the effect below).
  async function load() {
    setError(null);
    try {
      const [b, g, s, sr, f] = await Promise.all([
        api.getBook(id),
        api.getGenres(),
        api.getShelves(),
        api.getSeries(),
        api.getFormats(),
      ]);
      setBook(b);
      setGenres(g);
      setShelves(s);
      setSeries(sr);
      setFormats(f);
      setPagesInput(String(b.current_page));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleLogSubmit(e) {
    e.preventDefault();
    const newPage = Number(pagesInput);
    if (!Number.isFinite(newPage) || newPage < 0) {
      setLogError('Enter a valid page number');
      return;
    }
    if (book.total_pages && newPage > book.total_pages) {
      setLogError(`Can't exceed total pages (${book.total_pages})`);
      return;
    }
    setLogging(true);
    setLogError(null);
    // A To Read/Wishlist book hasn't been started: its pages count from 0, as
    // in logReading. Measuring from a leftover page threw the entry away and
    // still said "Progress saved" (found 2026-12-08).
    const notStarted = book.status === 'to_read' || book.status === 'wishlist';
    const fromPage = notStarted ? 0 : book.current_page;
    try {
      if (newPage > fromPage) {
        await api.logReading(id, { pages_read: newPage - fromPage, date: logDate });
      } else if (newPage < fromPage) {
        await api.updateBook(id, { current_page: newPage });
      }
      load();
      flash('Progress saved');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  async function handleDelete() {
    await api.deleteBook(id);
    navigate('/shelves');
  }

  async function handlePurchaseSubmit(e) {
    e.preventDefault();
    const price = Number(purchasePrice);
    if (!Number.isFinite(price) || price < 0) {
      setPurchaseError('Enter a valid price');
      return;
    }
    setPurchasing(true);
    setPurchaseError(null);
    try {
      await api.logPurchase(id, { date: purchaseDate, source: purchaseSource, price });
      setPurchaseSource('');
      setPurchasePrice('');
      setPurchaseOpen(false);
      await load();
      flash('Purchase logged');
    } catch (err) {
      setPurchaseError(err.message);
    } finally {
      setPurchasing(false);
    }
  }

  async function handleDeletePurchase(purchaseId) {
    await api.deletePurchase(purchaseId);
    load();
    flash('Purchase removed');
  }

  // One-tap "I'm starting this" for to_read/paused books — jumps straight to
  // 'reading' without going through Edit. Resuming a PAUSED book keeps its
  // start date; a To Read book starts today, even if it carries a leftover
  // start date (2026-12-06: one kept 15/10 and showed "Day 52" on its first day).
  async function handleStartReading() {
    setLogging(true);
    setLogError(null);
    try {
      await api.updateBook(id, startReadingPatch(book, logDate));
      load();
      flash('Started reading');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  // One-tap "I finished this" for when you don't want to bother updating the
  // exact page first. If total_pages is known, logs the remaining pages as a
  // normal delta via /log — the same auto-transition to 'read' + finish_date
  // the exact-page form already relies on, so this is just a shortcut to
  // that, not a separate code path. Without a total_pages to derive a delta
  // from, there's nothing meaningful to log, so it's a direct status update
  // instead — same start/finish-date fallback the /log auto-transition uses.
  async function handleMarkFinished() {
    setLogging(true);
    setLogError(null);
    try {
      if (book.total_pages && book.current_page < book.total_pages) {
        await api.logReading(id, { pages_read: book.total_pages - book.current_page, date: logDate });
      } else {
        await api.updateBook(id, {
          status: 'read',
          start_date: book.start_date || logDate,
          finish_date: book.finish_date || logDate,
        });
      }
      load();
      flash('Marked as finished');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  // One-tap "I'm putting this down for now" — plain status flip, no dates or
  // page logging involved, just like Start Reading.
  async function handlePause() {
    setLogging(true);
    setLogError(null);
    try {
      await api.updateBook(id, { status: 'paused' });
      load();
      flash('Paused');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  // One-tap "I'm not finishing this" for reading/paused books. Unlike
  // Finished, there's no remaining-pages delta to log — giving up on a book
  // isn't "I read the rest of it" — so this is always a direct status
  // update, same finish_date fallback as Finished/Start Reading use.
  async function handleMarkDnf() {
    setLogging(true);
    setLogError(null);
    try {
      await api.updateBook(id, { status: 'dnf', finish_date: book.finish_date || logDate });
      load();
      flash('Marked as did not finish');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  // Removes a log entry. The local deleteLogEntry rolls the page back (and
  // un-finishes the book) when that entry is what put the book where it is — see
  // localdb/routes/readingLog.js.
  // A day can hold several sessions (one row each); they're deleted newest first so
  // each deletion still sees the book exactly where that session left it.
  async function handleDeleteLogDay(day) {
    for (const entry of [...day.entries].reverse()) {
      await api.deleteLogEntry(entry.id);
    }
    load();
    flash(day.entries.length > 1 ? 'Day removed' : 'Entry removed');
  }

  // "I tapped Finished by mistake." Reverses it: the entry that took the book to
  // its last page is removed (which rolls the page back and returns the book to
  // "reading" with no finish date). A book that was marked read without such an
  // entry (e.g. no total page count) just goes back to reading.
  async function handleUndoFinished() {
    setLogging(true);
    setLogError(null);
    try {
      const finishing = book.total_pages
        ? [...(book.readingLog || [])].reverse().find((e) => e.current_page_after >= book.total_pages)
        : null;
      if (finishing) {
        await api.deleteLogEntry(finishing.id);
      } else {
        await api.updateBook(id, { status: 'reading', finish_date: null });
      }
      load();
      flash('Back to reading');
    } catch (err) {
      setLogError(err.message);
    } finally {
      setLogging(false);
    }
  }

  // Click a star to set that rating directly, without opening Edit — same
  // idea as the Finished button above, a fast path for something the Edit
  // modal already supports.
  async function handleSetRating(n) {
    setRatingSaving(true);
    try {
      await api.updateBook(id, { rating: n });
      load();
      flash(`Rated ${n} star${n === 1 ? '' : 's'}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRatingSaving(false);
    }
  }

  async function handleReread() {
    setRereading(true);
    try {
      await api.rereadBook(id);
      load();
      flash('Started a new read');
    } catch (err) {
      setError(err.message);
    } finally {
      setRereading(false);
    }
  }

  if (loading) return <div className="loading">Loading book…</div>;

  const pct = book?.total_pages ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100)) : null;
  const currencySymbol = getCurrencySymbol();
  const logDays = groupLogByDay(book?.readingLog);
  const daysToFinish =
    book && (book.status === 'read' || book.status === 'dnf') ? daysTaken(book.start_date, book.finish_date) : null;

  // Estimated finish — see paceEstimate.js for the rules (and the two ways this has
  // been wrong before).
  const paceEstimate = estimateFinish(book);

  return (
    <div>
      {/* With a book loaded the back button lives in the hero below; this
          plain one is only for the error state, where there's no hero — it
          must still render so a failed load isn't a dead end. */}
      {(error || !book) && (
        <button className="btn btn-secondary btn-sm" onClick={() => navigate(back.path, { state: { restoreScroll: true } })} style={{ marginBottom: 16 }}>
          <ArrowLeft size={15} strokeWidth={2} />
          Back to {back.label}
        </button>
      )}

      {error && <div className="error-box">{error}</div>}

      {!error && book && (
      <div className="book-detail">
        <div className="series-hero book-hero">
          <button
            type="button"
            className="round-back"
            onClick={() => navigate(back.path, { state: { restoreScroll: true } })}
            aria-label={`Back to ${back.label}`}
          >
            <ArrowLeft size={20} strokeWidth={2.5} />
          </button>

          <BookCover
            src={book.cover_url}
            title={book.title}
            author={book.author}
            size="lg"
            className="book-hero-cover"
            placeholderClassName="book-hero-cover book-hero-cover-empty"
          />

          <div className="book-hero-meta">
            <div>
              <span className={`status-pill status-${book.status}`}>{STATUS_LABEL[book.status]}</span>
              {book.times_read > 0 && (
                <span className="tag" style={{ marginLeft: 8 }}>
                  Read {book.times_read + 1}×
                </span>
              )}
            </div>
            <h1 className="book-hero-title">{book.title}</h1>
            {book.author && <p className="book-hero-line">{book.author}</p>}
            {book.series_name && (
              <p className="book-hero-line">
                {book.series_name}
                {book.series_position ? ` #${book.series_position}` : ''}
              </p>
            )}
            {(book.format || book.publication_year) && (
              <p className="book-hero-line book-hero-small">
                {book.format}
                {book.format && book.publication_year ? ' · ' : ''}
                {book.publication_year ? `Published ${book.publication_year}` : ''}
              </p>
            )}
            <div className="stars stars-interactive" onMouseLeave={() => setHoverRating(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="star-btn"
                  onClick={() => handleSetRating(n)}
                  onMouseEnter={() => setHoverRating(n)}
                  disabled={ratingSaving}
                  aria-label={`Rate ${n} star${n === 1 ? '' : 's'}`}
                >
                  {n <= (hoverRating || book.rating || 0) ? '★' : '☆'}
                </button>
              ))}
            </div>
          </div>

          <div className="book-hero-actions">
            {/* One clear primary action for where the book is in its life; a
                quieter secondary; everything else (and Delete) behind "…". */}
            {(book.status === 'to_read' || book.status === 'paused') && (
              <button className="btn" onClick={handleStartReading} disabled={logging}>
                <Play size={16} strokeWidth={2} />
                {logging ? 'Saving…' : book.status === 'paused' ? 'Resume reading' : 'Start reading'}
              </button>
            )}
            {book.status === 'reading' && (
              <button className="btn" onClick={handleMarkFinished} disabled={logging}>
                <Check size={16} strokeWidth={2} />
                {logging ? 'Saving…' : 'Finished'}
              </button>
            )}
            {(book.status === 'read' || book.status === 'dnf') && (
              <button className="btn" onClick={handleReread} disabled={rereading}>
                <RotateCcw size={16} strokeWidth={2} />
                {rereading ? 'Starting…' : 'Read again'}
              </button>
            )}
            {book.status === 'reading' && (
              <button className="btn btn-secondary" onClick={handlePause} disabled={logging}>
                <Pause size={16} strokeWidth={2} />
                Pause
              </button>
            )}
            {(book.status === 'to_read' || book.status === 'paused') && (
              <button className="btn btn-secondary" onClick={handleMarkFinished} disabled={logging}>
                <Check size={16} strokeWidth={2} />
                Finished
              </button>
            )}

            <div className="action-menu-wrap">
              <button
                type="button"
                className="round-icon-btn"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More actions"
                aria-expanded={menuOpen}
              >
                <MoreHorizontal size={20} strokeWidth={2.25} />
              </button>
              {menuOpen && (
                <>
                  <div className="action-menu-backdrop" onClick={() => setMenuOpen(false)} />
                  <div className="action-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setShowEdit(true);
                      }}
                    >
                      <Pencil size={16} strokeWidth={2} />
                      Edit details
                    </button>
                    {book.status === 'read' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          handleUndoFinished();
                        }}
                      >
                        <Undo2 size={16} strokeWidth={2} />
                        Undo finished
                      </button>
                    )}
                    {(book.status === 'reading' || book.status === 'paused') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          handleMarkDnf();
                        }}
                      >
                        <X size={16} strokeWidth={2} />
                        Did not finish
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="action-menu-danger"
                      onClick={() => {
                        setMenuOpen(false);
                        setShowDeleteConfirm(true);
                      }}
                    >
                      <Trash2 size={16} strokeWidth={2} />
                      Delete book
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {(book.genres.length > 0 || book.shelves.length > 0) && (
          <p className="book-meta-line">
            {[...book.genres, ...book.shelves].map((x) => x.name).join(' · ')}
          </p>
        )}

        {book.total_pages ? (
          <>
            <div className="stat-row">
              <div>
                <div className="stat-row-value">{book.current_page}</div>
                <div className="stat-row-label">Page</div>
              </div>
              <div>
                <div className="stat-row-value">{book.total_pages}</div>
                <div className="stat-row-label">Pages</div>
              </div>
              <div>
                <div className="stat-row-value">{pct}%</div>
                <div className="stat-row-label">Done</div>
              </div>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            {paceEstimate && (
              <div className="progress-label">
                At your recent pace ({paceEstimate.pace} pages/day), estimated finish: ~
                {paceEstimate.finishDate} ({paceEstimate.daysRemaining} days)
              </div>
            )}
          </>
        ) : null}

        {(book.start_date || ((book.status === 'read' || book.status === 'dnf') && book.finish_date)) && (
          <p className="book-meta-line">
            {book.start_date && <>Started {formatDate(book.start_date)}</>}
            {book.start_date && (book.status === 'read' || book.status === 'dnf') && book.finish_date && ' · '}
            {(book.status === 'read' || book.status === 'dnf') && book.finish_date && <>Finished {formatDate(book.finish_date)}</>}
            {daysToFinish && <> · {daysToFinish} {daysToFinish === 1 ? 'day' : 'days'}</>}
          </p>
        )}

        {book.status !== 'read' && book.status !== 'dnf' && book.status !== 'wishlist' && (
          <>
            <div className="section-title">Progress</div>
            <div className="inline-form">
              <form onSubmit={handleLogSubmit} className="panel-form">
                <div className="field">
                  <label htmlFor="current_page_input">Current page</label>
                  <input
                    id="current_page_input"
                    type="number"
                    min="0"
                    className="input"
                    value={pagesInput}
                    onChange={(e) => setPagesInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="log_date">Date</label>
                  <input
                    id="log_date"
                    type="date"
                    className="input"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                  />
                </div>
                {Number(pagesInput) > book.current_page && (
                  <p className="panel-form-hint">+{Number(pagesInput) - book.current_page} pages since last update</p>
                )}
                <button className="btn panel-form-submit" type="submit" disabled={logging}>
                  {logging ? 'Saving…' : 'Update Progress'}
                </button>
              </form>
              {logError && <p className="panel-form-error">{logError}</p>}
            </div>
          </>
        )}

        <div className="section-title">Description</div>
        {book.description ? (
          <>
            <p
              className={descExpanded ? undefined : 'description-clamp'}
              style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}
            >
              {plainDescription(book.description)}
            </p>
            {plainDescription(book.description).length > 220 && (
              <button type="button" className="link-btn" onClick={() => setDescExpanded((v) => !v)}>
                {descExpanded ? 'Show less' : 'Show more'}
              </button>
            )}
          </>
        ) : (
          <p className="book-meta-line" style={{ marginTop: 0 }}>
            No description yet — you can add one from Edit.
          </p>
        )}

        {book.notes && (
          <>
            <div className="section-title">Notes</div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{book.notes}</p>
          </>
        )}

        {book.readingLog?.length > 0 && (
          <>
            <button
              type="button"
              className="section-toggle"
              onClick={() => setHistoryOpen((v) => !v)}
              aria-expanded={historyOpen}
            >
              <span>
                Reading history <span className="section-toggle-count">({logDays.length})</span>
              </span>
              {historyOpen ? <ChevronUp size={18} strokeWidth={2.5} /> : <ChevronDown size={18} strokeWidth={2.5} />}
            </button>
            {historyOpen && (
              <ul className="log-list">
                {[...logDays].reverse().map((day) => (
                  <li key={day.date}>
                    <span>{formatDate(day.date)}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      +{day.pages} pages
                      {day.upTo ? ` (up to p. ${day.upTo})` : ''}
                      <button
                        type="button"
                        className="priority-btn"
                        onClick={() => handleDeleteLogDay(day)}
                        title={day.entries.length > 1 ? "Remove this day's reading" : 'Remove this log entry'}
                      >
                        ×
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {book.readHistory?.length > 0 && (
          <>
            <div className="section-title">Past read-throughs</div>
            <ul className="log-list">
              {[...book.readHistory].reverse().map((entry) => (
                <li key={entry.id}>
                  <span>
                    {entry.start_date ? formatDate(entry.start_date) : '—'} →{' '}
                    {entry.finish_date ? formatDate(entry.finish_date) : 'not finished'}
                    {entry.status === 'dnf' && ' · Did not finish'}
                  </span>
                  <span>{entry.rating ? '★'.repeat(entry.rating) : '—'}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="section-title">Purchases</div>
        {book.purchases?.length > 0 && (
          <ul className="log-list">
            {[...book.purchases].reverse().map((entry) => (
              <li key={entry.id}>
                <span>
                  {formatDate(entry.date)}
                  {entry.source ? ` · ${entry.source}` : ''}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {currencySymbol}{entry.price.toFixed(2)}
                  <button
                    type="button"
                    className="priority-btn"
                    onClick={() => handleDeletePurchase(entry.id)}
                    title="Remove this purchase"
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <ShelfRow
          label="Log a purchase"
          subtitle={`Even ${currencySymbol}0 for a gift marks it as owned`}
          icon={Wallet}
          onClick={() => setPurchaseOpen((v) => !v)}
        />
        {purchaseOpen && (
          <div className="inline-form">
            <form onSubmit={handlePurchaseSubmit} className="panel-form">
              <div className="field">
                <label htmlFor="purchase_date">Date</label>
                <input
                  id="purchase_date"
                  type="date"
                  className="input"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="purchase_price">Price ({currencySymbol}, optional)</label>
                <input
                  id="purchase_price"
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  placeholder="0.00"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                />
              </div>
              <div className="field panel-form-wide">
                <label htmlFor="purchase_source">Where from</label>
                <input
                  id="purchase_source"
                  className="input"
                  placeholder="Waterstones, gift from…"
                  value={purchaseSource}
                  onChange={(e) => setPurchaseSource(e.target.value)}
                />
              </div>
              <button className="btn panel-form-submit" type="submit" disabled={purchasing}>
                {purchasing ? 'Saving…' : 'Log Purchase'}
              </button>
            </form>
            {purchaseError && <p className="panel-form-error">{purchaseError}</p>}
          </div>
        )}
      </div>
      )}

      {toast}

      {showEdit && book && (
        <BookFormModal
          book={book}
          genreOptions={genres}
          shelfOptions={shelves}
          seriesOptions={series}
          formatOptions={formats}
          onClose={() => setShowEdit(false)}
          onSaved={() => {
            setShowEdit(false);
            load();
          }}
        />
      )}

      {showDeleteConfirm && book && (
        <ConfirmModal
          title="Delete this book?"
          message={`Delete "${book.title}"? This cannot be undone.`}
          onCancel={() => setShowDeleteConfirm(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
