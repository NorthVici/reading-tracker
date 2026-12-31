import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, PenLine } from 'lucide-react';
import { api } from '../api.js';
import BookCard from '../components/BookCard.jsx';
import BookCover from '../components/BookCover.jsx';
import BulkEditButton from '../components/BulkEditButton.jsx';
import { splitAuthors } from '../authorNames.js';

// Same cover fan as SeriesDetail, front cover first.
const FAN = [
  { rotate: 6, y: 0 },
  { rotate: -4, y: 8 },
  { rotate: -13, y: 18 },
];

// One author's books (including ones they co-wrote), laid out like a series
// page: cover-fan hero, then the books in first-published order (books with
// no year last, then by title).
export default function AuthorDetail() {
  const { name } = useParams();
  const navigate = useNavigate();
  const [allBooks, setAllBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    api
      .getBooks({ search: name })
      .then(setAllBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [name]);

  // The search also matches titles and partial names, so keep only books
  // where this is one of the listed authors.
  const books = useMemo(
    () =>
      allBooks
        .filter((b) => splitAuthors(b.author).includes(name))
        .sort(
          (a, b) =>
            (a.publication_year ?? Infinity) - (b.publication_year ?? Infinity) || a.title.localeCompare(b.title)
        ),
    [allBooks, name]
  );

  const fanBooks = books.filter((b) => b.cover_url).slice(0, 3);
  const read = books.filter((b) => b.status === 'read').length;

  return (
    <div className="series-detail">
      <div className="series-hero">
        <button type="button" className="round-back" onClick={() => navigate('/authors')} aria-label="Back to Authors">
          <ArrowLeft size={20} strokeWidth={2.5} />
        </button>

        <div className="series-fan">
          {fanBooks.length === 0 && <PenLine size={56} strokeWidth={1.5} className="series-fan-empty" />}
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
            Author · {books.length} {books.length === 1 ? 'book' : 'books'} · {read} read
          </div>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading books…</div>}

      {!loading && !error && (
        <>
          <div className="shelf-list-label list-meta-count">
            Books
            <BulkEditButton books={books} onDone={() => api.getBooks({ search: name }).then(setAllBooks)} />
          </div>
          {books.length === 0 && <div className="empty-hint">No books by this author.</div>}
          <div className="book-rows">
            {books.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
