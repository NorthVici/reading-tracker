import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '../api.js';
import BookCard from './BookCard.jsx';
import BookCover from './BookCover.jsx';
import BulkEditButton from './BulkEditButton.jsx';
import { sortBooks } from '../sort.js';
import { useReturningState, useRestoreScroll } from '../useScrollRestore.js';

// Same cover fan as SeriesDetail/GenreDetail, front cover first.
const FAN = [
  { rotate: 6, y: 0 },
  { rotate: -4, y: 8 },
  { rotate: -13, y: 18 },
];

// One group of books (a rating, a decade) laid out like a genre page: cover-fan
// hero, "N books" + sort menu, then the book rows. Loads the whole library and
// keeps the books `select` picks (a few hundred rows, the same as the list pages).
//
// Back goes to `back.to` — or to Stats when the page was opened by tapping a
// Stats chart bar. That origin is remembered (useReturningState) so it still
// holds after opening a book and coming back.
export default function BookGroupDetail({ groupKey, title, kind, icon: Icon, select, back, sortOptions, defaultSort, note }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [savedSort, setSortOption] = useReturningState(`group-sort:${groupKey}`, defaultSort);
  // A remembered sort this page doesn't offer falls back to the default.
  const sortOption = sortOptions.some((o) => o.key === savedSort) ? savedSort : defaultSort;
  const [cameFrom] = useReturningState(`group-from:${groupKey}`, location.state?.from || null);

  useEffect(() => {
    setLoading(true);
    api
      .getBooks({})
      .then(setAll)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [groupKey]);

  useRestoreScroll(!loading);

  const books = useMemo(() => select(all), [all, select]);
  const sorted = useMemo(() => sortBooks(books, sortOption), [books, sortOption]);
  const fanBooks = books.filter((b) => b.cover_url).slice(0, 3);
  const read = books.filter((b) => b.status === 'read').length;
  const backTo = cameFrom === '/stats' ? { to: '/stats', label: 'Stats' } : back;

  return (
    <div className="series-detail">
      <div className="series-hero">
        <button
          type="button"
          className="round-back"
          onClick={() => navigate(backTo.to, { state: { restoreScroll: true } })}
          aria-label={`Back to ${backTo.label}`}
        >
          <ArrowLeft size={20} strokeWidth={2.5} />
        </button>

        <div className="series-fan">
          {fanBooks.length === 0 && <Icon size={56} strokeWidth={1.5} className="series-fan-empty" />}
          {[...fanBooks].reverse().map((b, i) => {
            const depth = fanBooks.length - 1 - i; // 0 = front
            const { rotate, y } = FAN[depth];
            return (
              <BookCover
                key={b.id}
                src={b.cover_url}
                title={b.title}
                size="md"
                className="series-fan-cover"
                style={{
                  transform: `translateY(${y}px) rotate(${rotate}deg)`,
                  zIndex: fanBooks.length - depth,
                  marginLeft: i === 0 ? 0 : -46,
                }}
              />
            );
          })}
        </div>

        <h1 className="series-hero-title">{title}</h1>
        {!loading && books.length > 0 && (
          <div className="series-hero-sub">
            {kind} · {books.length} {books.length === 1 ? 'book' : 'books'} · {read} read
          </div>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading books…</div>}

      {!loading && !error && (
        <>
          {books.length === 0 && <div className="empty-hint">No books here.</div>}
          {books.length > 0 && (
            <div className="list-meta">
              <span className="list-meta-count">
                {books.length} {books.length === 1 ? 'book' : 'books'}
                <BulkEditButton books={sorted} onDone={() => api.getBooks({}).then(setAll)} />
              </span>
              <select
                className="select select-compact"
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                aria-label="Sort books"
              >
                {sortOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="book-rows">
            {sorted.map((book) => (
              <BookCard key={book.id} book={book} note={note ? note(book) : null} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
