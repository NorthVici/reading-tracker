import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers } from 'lucide-react';
import { api } from '../api.js';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';

// Every series in the library, one row each, with the first book's cover as
// the tile. Grouped client-side from the full book list rather than from
// GET /series (which only has name + count) so each row can also show how
// many are read and borrow a cover, without N extra requests.
export default function SeriesList() {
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

  const seriesRows = useMemo(() => {
    const byName = new Map();
    for (const b of books) {
      if (!b.series_name) continue;
      byName.set(b.series_name, [...(byName.get(b.series_name) || []), b]);
    }
    return [...byName.entries()]
      .map(([name, members]) => {
        // Book 1 first (unnumbered last) so the tile is the series' first cover.
        const ordered = [...members].sort(
          (a, b) => (a.series_position ?? Infinity) - (b.series_position ?? Infinity)
        );
        return {
          name,
          total: members.length,
          read: members.filter((b) => b.status === 'read').length,
          cover: ordered.find((b) => b.cover_url)?.cover_url || null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [books]);

  return (
    <div>
      <PageHeader title="Series" subtitle="Every series in your library." back={{ to: '/shelves', label: 'Shelves' }} />

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your series…</div>}

      {!loading && !error && (
        <div className="shelf-list">
          {seriesRows.length === 0 && (
            <div className="empty-hint">No series yet — add a series name when editing a book.</div>
          )}
          {seriesRows.map((s) => (
            <ShelfRow
              key={s.name}
              label={s.name}
              icon={Layers}
              cover={s.cover}
              subtitle={`${s.total} ${s.total === 1 ? 'book' : 'books'} · ${s.read} read`}
              onClick={() => navigate(`/series/${encodeURIComponent(s.name)}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
