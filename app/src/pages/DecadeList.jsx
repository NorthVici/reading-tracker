import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { api } from '../api.js';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { rememberScroll, useRestoreScroll } from '../useScrollRestore.js';
import { UNKNOWN_DECADE, booksInDecade, decadeKeys, decadeLabel } from '../bookGroups.js';

// Shelves → More views → Decades: every decade the library's books were first
// published in, newest first like the Stats chart, then "Unknown year" for
// books with no first-published year. See bookGroups.js.
export default function DecadeList() {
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

  useRestoreScroll(!loading);

  const rows = useMemo(
    () =>
      decadeKeys(books).map((key) => {
        const members = booksInDecade(books, key);
        return {
          key,
          total: members.length,
          read: members.filter((b) => b.status === 'read').length,
          cover: members.find((b) => b.cover_url)?.cover_url || null,
        };
      }),
    [books]
  );

  return (
    <div>
      <PageHeader
        title="Decades"
        subtitle="Your books by the decade they were first published."
        back={{ to: '/shelves', label: 'Shelves' }}
      />

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your decades…</div>}

      {!loading && !error && (
        <div className="shelf-list">
          {rows.length === 0 && <div className="empty-hint">No books yet.</div>}
          {rows.map((r) => (
            <ShelfRow
              key={r.key}
              label={decadeLabel(r.key)}
              icon={CalendarRange}
              cover={r.cover}
              subtitle={
                r.key === UNKNOWN_DECADE
                  ? `${r.total} ${r.total === 1 ? 'book has' : 'books have'} no first-published year`
                  : `${r.total} ${r.total === 1 ? 'book' : 'books'} · ${r.read} read`
              }
              onClick={() => {
                rememberScroll('/decades');
                navigate(`/decades/${r.key}`);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
