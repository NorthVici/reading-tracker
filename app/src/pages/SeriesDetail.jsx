import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { api } from '../api.js';
import BookCard from '../components/BookCard.jsx';
import BookCover from '../components/BookCover.jsx';
import BulkEditButton from '../components/BulkEditButton.jsx';

// Rotation/offset for the fanned cover stack, front cover first. Rendered
// back-to-front so the first book ends up rightmost and on top.
const FAN = [
  { rotate: 6, y: 0 },
  { rotate: -4, y: 8 },
  { rotate: -13, y: 18 },
];

function seriesStatus(books) {
  const read = books.filter((b) => b.status === 'read').length;
  if (read === books.length) return `Finished (${read}/${books.length})`;
  if (books.some((b) => b.status === 'reading')) return `Reading (${read}/${books.length})`;
  if (read > 0) return `In progress (${read}/${books.length})`;
  return `Not started (0/${books.length})`;
}

// One series' books in reading order, laid out as a cover-fan hero followed by
// a numbered list. GET /books?series= already sorts by series_position
// (unnumbered last, then title), so no client-side sort here.
export default function SeriesDetail() {
  const { name } = useParams();
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    api
      .getBooks({ series: name })
      .then(setBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [name]);

  const fanBooks = books.filter((b) => b.cover_url).slice(0, 3);

  return (
    <div className="series-detail">
      <div className="series-hero">
        <button type="button" className="round-back" onClick={() => navigate('/series')} aria-label="Back to Series">
          <ArrowLeft size={20} strokeWidth={2.5} />
        </button>

        <div className="series-fan">
          {fanBooks.length === 0 && <Layers size={56} strokeWidth={1.5} className="series-fan-empty" />}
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
        {!loading && books.length > 0 && <div className="series-hero-sub">Series · {seriesStatus(books)}</div>}
      </div>

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading series…</div>}

      {!loading && !error && (
        <>
          <div className="shelf-list-label list-meta-count">
            Books
            <BulkEditButton books={books} onDone={() => api.getBooks({ series: name }).then(setBooks)} />
          </div>
          {books.length === 0 && <div className="empty-hint">No books in this series.</div>}
          <div className="book-rows">
            {books.map((book) => (
              <BookCard key={book.id} book={book} hideSeries />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
