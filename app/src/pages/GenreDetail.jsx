import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Tag } from 'lucide-react';
import { api } from '../api.js';
import BookCard from '../components/BookCard.jsx';
import BookCover from '../components/BookCover.jsx';
import BulkEditButton from '../components/BulkEditButton.jsx';
import { sortBooks, SORT_OPTIONS_DEFAULT } from '../sort.js';
import { useReturningState, useRestoreScroll } from '../useScrollRestore.js';

// Same cover fan as SeriesDetail, front cover first.
const FAN = [
  { rotate: 6, y: 0 },
  { rotate: -4, y: 8 },
  { rotate: -13, y: 18 },
];

// One genre's books, laid out like a series/author page: cover-fan hero, then
// the books. Genres can hold 100+ books, so unlike those pages there's a sort
// menu (default Author A–Z, remembered on Back) and the scroll position is
// restored when coming back from a book.
export default function GenreDetail() {
  const { name } = useParams();
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortOption, setSortOption] = useReturningState(`genre-sort:${name}`, 'author_az');

  useEffect(() => {
    setLoading(true);
    api
      .getBooks({ genre: name })
      .then(setBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [name]);

  useRestoreScroll(!loading);

  const sorted = useMemo(() => sortBooks(books, sortOption), [books, sortOption]);
  const fanBooks = books.filter((b) => b.cover_url).slice(0, 3);
  const read = books.filter((b) => b.status === 'read').length;

  return (
    <div className="series-detail">
      <div className="series-hero">
        <button type="button" className="round-back" onClick={() => navigate('/genres')} aria-label="Back to Genres">
          <ArrowLeft size={20} strokeWidth={2.5} />
        </button>

        <div className="series-fan">
          {fanBooks.length === 0 && <Tag size={56} strokeWidth={1.5} className="series-fan-empty" />}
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

        <h1 className="series-hero-title">{name}</h1>
        {!loading && books.length > 0 && (
          <div className="series-hero-sub">
            Genre · {books.length} {books.length === 1 ? 'book' : 'books'} · {read} read
          </div>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading books…</div>}

      {!loading && !error && (
        <>
          {books.length === 0 && <div className="empty-hint">No books in this genre.</div>}
          {books.length > 0 && (
            <div className="list-meta">
              <span className="list-meta-count">
                {books.length} {books.length === 1 ? 'book' : 'books'}
                <BulkEditButton books={sorted} onDone={() => api.getBooks({ genre: name }).then(setBooks)} />
              </span>
              <select
                className="select select-compact"
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                aria-label="Sort books"
              >
                {SORT_OPTIONS_DEFAULT.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="book-rows">
            {sorted.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
