import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star } from 'lucide-react';
import { api } from '../api.js';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { RATING_KEYS, NOT_RATED, booksWithRating, ratingLabel } from '../bookGroups.js';

// Shelves → More views → Ratings: one row per star rating, 5 down to 1, then
// "Not rated" (finished/DNF books without a rating). Grouped client-side from
// the full book list, like the Genres list. See bookGroups.js.
export default function RatingList() {
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .getBooks({})
      .then(setBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const rows = useMemo(
    () =>
      RATING_KEYS.map((key) => {
        const members = booksWithRating(books, key);
        return {
          key,
          total: members.length,
          read: members.filter((b) => b.status === 'read').length,
          cover: members.find((b) => b.cover_url)?.cover_url || null,
        };
      }).filter((r) => r.total > 0),
    [books]
  );

  return (
    <div>
      <PageHeader title="Ratings" subtitle="Your books by how you rated them." back={{ to: '/shelves', label: 'Shelves' }} />

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your ratings…</div>}

      {!loading && !error && (
        <div className="shelf-list">
          {rows.length === 0 && <div className="empty-hint">No rated books yet — tap the stars on a book to rate it.</div>}
          {rows.map((r) => (
            <ShelfRow
              key={r.key}
              label={ratingLabel(r.key)}
              icon={Star}
              cover={r.cover}
              subtitle={
                r.key === NOT_RATED
                  ? `${r.total} read or DNF ${r.total === 1 ? 'book' : 'books'} with no rating`
                  : `${r.total} ${r.total === 1 ? 'book' : 'books'} · ${r.read} read`
              }
              onClick={() => navigate(`/ratings/${r.key}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
