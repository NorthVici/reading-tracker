import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, X, Heart, Wallet, Bookmark, Play, DatabaseBackup } from 'lucide-react';
import { api } from '../api.js';
import { getCurrencySymbol } from '../currency.js';
import { formatDate, todayLocal } from '../dates.js';
import { startReadingPatch } from '../startDate.js';
import { estimateFinish } from '../paceEstimate.js';
import { sortBooks } from '../sort.js';
import { backupIsStale, daysSinceBackup } from '../backupStatus.js';
import BookCard from '../components/BookCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import ShelfRow from '../components/ShelfRow.jsx';
import UpNext from '../components/UpNext.jsx';
import { useToast } from '../useToast.jsx';
import BookCover from '../components/BookCover.jsx';
import { rememberScroll, useRestoreScroll } from '../useScrollRestore.js';

// Days elapsed since start_date, inclusive of both endpoints (starting the
// book today counts as day 1) — this is about this specific book, not a
// cross-book streak.
function daysOnBook(startDate) {
  if (!startDate) return null;
  const start = new Date(`${startDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - start) / 86400000) + 1;
  return Math.max(1, diff);
}

function bookCount(n) {
  return `${n} ${n === 1 ? 'book' : 'books'}`;
}

export default function Home() {
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  useRestoreScroll(!loading);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [quickLinks, setQuickLinks] = useState({ wishlistCount: 0, toReadCount: 0, totalSpent: 0 });
  const [upNext, setUpNext] = useState(null);
  const [libraryEmpty, setLibraryEmpty] = useState(false);
  const [lastFinished, setLastFinished] = useState(null);
  const [year, setYear] = useState({ year: new Date().getFullYear(), booksRead: 0, goal: null });
  const currencySymbol = getCurrencySymbol();
  const [toast, flash] = useToast();

  async function load() {
    setError(null);
    try {
      const [reading, wishlist, toRead, finished, stats] = await Promise.all([
        api.getBooks({ status: 'reading' }),
        api.getBooks({ status: 'wishlist' }),
        api.getBooks({ status: 'to_read' }),
        api.getBooks({ status: 'read' }),
        api.getStats(),
      ]);
      // The full record of each current book carries its reading log, which the
      // pace / finish estimate needs (usually one or two books).
      const [goals, ...readingDetails] = await Promise.all([
        api.getGoals(stats.year),
        ...reading.map((b) => api.getBook(b.id)),
      ]);
      setBooks(readingDetails);
      setLibraryEmpty(reading.length + wishlist.length + toRead.length + finished.length === 0);
      // First book in your manual TBR order (books with no position sort last).
      setUpNext(sortBooks(toRead, 'priority')[0] || null);
      // Most recently finished — the date-read sort already puts newest first.
      setLastFinished(sortBooks(finished, 'date_read')[0] || null);
      setYear({
        year: stats.year,
        booksRead: stats.totalBooksReadThisYear,
        goal: goals.find((g) => g.type === 'total_books') || null,
      });
      setQuickLinks({
        wishlistCount: wishlist.length,
        toReadCount: toRead.length,
        totalSpent: stats.totalSpent,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function startEdit(book) {
    setEditingId(book.id);
    setEditValue(String(book.current_page));
  }

  async function saveEdit(book) {
    const newPage = Number(editValue);
    if (!Number.isFinite(newPage) || newPage < 0) return;
    if (book.total_pages && newPage > book.total_pages) {
      setError(`Can't exceed total pages (${book.total_pages})`);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (newPage > book.current_page) {
        await api.logReading(book.id, { pages_read: newPage - book.current_page, date: todayLocal() });
      } else if (newPage !== book.current_page) {
        await api.updateBook(book.id, { current_page: newPage });
      }
      setEditingId(null);
      await load();
      flash('Progress saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Same as the book page's Finished button: log the remaining pages so Stats
  // counts them (the log auto-moves the book to Read), or, with no page count to
  // log against, just mark it read.
  async function markFinished(book) {
    setError(null);
    setBusy(true);
    try {
      if (book.total_pages && book.current_page < book.total_pages) {
        await api.logReading(book.id, { pages_read: book.total_pages - book.current_page, date: todayLocal() });
      } else {
        await api.updateBook(book.id, {
          status: 'read',
          start_date: book.start_date || todayLocal(),
          finish_date: book.finish_date || todayLocal(),
        });
      }
      await load();
      flash(`Finished "${book.title}"`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function startUpNext() {
    if (!upNext) return;
    setBusy(true);
    try {
      await api.updateBook(upNext.id, startReadingPatch(upNext, todayLocal()));
      await load();
      flash(`Started "${upNext.title}"`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading">Loading…</div>;

  return (
    <div className="home-page">
      <PageHeader eyebrow={formatDate(todayLocal())} title="Welcome back" subtitle="What are you reading today?" />

      {error && <div className="error-box">{error}</div>}

      {/* The on-device database is the only copy of the library, so an empty one
          means "restore your backup" and an old backup means "take a new one". */}
      {libraryEmpty && (
        <div className="home-notice" role="button" tabIndex={0} onClick={() => navigate('/settings')} onKeyDown={(e) => e.key === 'Enter' && navigate('/settings')}>
          <DatabaseBackup size={20} strokeWidth={2} />
          <div>
            <strong>Your library is empty</strong>
            <span>Got a backup file? Settings → Restore from backup. Otherwise, tap + on Shelves to add your first book.</span>
          </div>
        </div>
      )}
      {!libraryEmpty && backupIsStale() && (
        <div className="home-notice" role="button" tabIndex={0} onClick={() => navigate('/settings')} onKeyDown={(e) => e.key === 'Enter' && navigate('/settings')}>
          <DatabaseBackup size={20} strokeWidth={2} />
          <div>
            <strong>{daysSinceBackup() === null ? 'You haven\'t backed up yet' : `Last backup was ${daysSinceBackup()} days ago`}</strong>
            <span>This phone holds the only copy of your library. Tap to back it up.</span>
          </div>
        </div>
      )}

      <div className="shelf-list-label home-label">
        Currently reading
        {books.length === 1 && daysOnBook(books[0].start_date) !== null && ` · Day ${daysOnBook(books[0].start_date)}`}
      </div>

      {books.length === 0 ? (
        <div className="home-empty">
          <p>You're not currently reading anything.</p>
          {upNext ? (
            <button className="btn" onClick={startUpNext} disabled={busy}>
              <Play size={14} strokeWidth={2.5} />
              Start "{upNext.title}"
            </button>
          ) : (
            <button className="btn" onClick={() => navigate('/shelves')}>
              Go to Shelves
            </button>
          )}
        </div>
      ) : (
        // Progress-first, with no card (chosen 2026-10-25 from mockups): book row,
        // progress bar, an open number strip like Stats, then the two actions.
        <div className="home-reading-list">
          {books.map((book) => {
            const pct = book.total_pages
              ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100))
              : null;
            const day = daysOnBook(book.start_date);
            const estimate = estimateFinish(book);
            const finish = estimate && formatDate(estimate.finishISO).slice(0, 5); // DD/MM
            const open = () => {
              rememberScroll('/');
              navigate(`/books/${book.id}`, { state: { from: '/' } });
            };
            return (
              <div className="home-now" key={book.id}>
                <div
                  className="home-now-book"
                  role="button"
                  tabIndex={0}
                  onClick={open}
                  onKeyDown={(e) => e.key === 'Enter' && open()}
                >
                  <BookCover src={book.cover_url} title={book.title} author={book.author} size="sm" className="home-now-cover" />
                  <div className="home-now-body">
                    <div className="home-now-title">{book.title}</div>
                    {book.author && <div className="home-now-author">{book.author}</div>}
                    {books.length > 1 && day !== null && <div className="home-now-author">Day {day}</div>}
                    <div className="home-now-page">
                      Page {book.current_page}
                      {book.total_pages ? <span> of {book.total_pages}</span> : null}
                    </div>
                  </div>
                </div>

                {pct !== null && (
                  <div className="home-now-progress">
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span>{pct}%</span>
                  </div>
                )}

                {estimate && (
                  <div className="home-now-strip">
                    <div>
                      <strong>{Math.round(estimate.pace)}</strong>
                      <span>Pages/day</span>
                    </div>
                    <div>
                      <strong>{book.total_pages - book.current_page}</strong>
                      <span>Pages left</span>
                    </div>
                    <div>
                      <strong>~{finish}</strong>
                      <span>Finish</span>
                    </div>
                  </div>
                )}

                {editingId === book.id ? (
                  <div className="home-reading-edit">
                    <input
                      type="number"
                      className="input"
                      placeholder="Current page"
                      aria-label="Current page"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="round-icon-btn"
                      onClick={() => saveEdit(book)}
                      disabled={busy}
                      aria-label="Save current page"
                    >
                      <Check size={16} strokeWidth={2.5} />
                    </button>
                    <button type="button" className="round-icon-btn" onClick={() => setEditingId(null)} aria-label="Cancel">
                      <X size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                ) : (
                  <div className="home-now-actions">
                    <button type="button" className="btn" onClick={() => startEdit(book)} disabled={busy}>
                      Update page
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => markFinished(book)} disabled={busy}>
                      Finished
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* With nothing being read, the empty state above already offers upNext. */}
      <UpNext
        top={books.length > 0 ? upNext : null}
        onStartTop={startUpNext}
        busy={busy}
        reload={load}
        flash={flash}
      />

      <div className="shelf-list-label home-label">{year.year} so far</div>
      <div className="home-year" onClick={() => navigate('/stats')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('/stats')}>
        {year.goal ? (
          <>
            <div className="home-year-line">
              <span className="home-year-big">{year.goal.count}</span> of {year.goal.target} books
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.min(100, year.goal.percent)}%` }} />
            </div>
            <div className="home-reading-meta">
              {year.goal.count >= year.goal.target
                ? 'Goal reached'
                : year.goal.pace === undefined
                  ? `${year.goal.percent}% of your goal`
                  : year.goal.pace >= 0
                    ? `${year.goal.pace} ahead of pace`
                    : `${Math.abs(year.goal.pace)} behind pace`}
            </div>
          </>
        ) : (
          <div className="home-year-line">
            <span className="home-year-big">{year.booksRead}</span> {year.booksRead === 1 ? 'book' : 'books'} read
          </div>
        )}
      </div>

      {lastFinished && (
        <>
          <div className="shelf-list-label home-label">Last finished</div>
          <BookCard book={lastFinished} hideStatus />
        </>
      )}

      <div className="shelf-list-label home-label">Your library</div>
      <div className="shelf-list">
        <ShelfRow
          label="Wishlist"
          subtitle={bookCount(quickLinks.wishlistCount)}
          icon={Heart}
          onClick={() => navigate('/wishlist')}
        />
        <ShelfRow
          label="Purchased"
          subtitle={`${currencySymbol}${quickLinks.totalSpent.toFixed(2)} spent`}
          icon={Wallet}
          onClick={() => navigate('/purchased')}
        />
        <ShelfRow
          label="To Read"
          subtitle={bookCount(quickLinks.toReadCount)}
          icon={Bookmark}
          onClick={() => navigate('/shelves/to_read')}
        />
      </div>

      {toast}
    </div>
  );
}
