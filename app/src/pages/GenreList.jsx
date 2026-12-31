import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag } from 'lucide-react';
import { api } from '../api.js';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useReturningState } from '../useScrollRestore.js';

// Every genre in the library, one row each (the Series/Authors lists' twin),
// A–Z, with a cover from one of its books as the tile and "N books · X read".
// Grouped client-side from the full book list (each book carries its genres
// array), so no extra requests. Genres with no books aren't shown — tidy those
// in Settings → Manage genres.
export default function GenreList() {
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useReturningState('genres-search', '');

  useEffect(() => {
    api
      .getBooks({})
      .then(setBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const genreRows = useMemo(() => {
    const byName = new Map();
    for (const b of books) {
      for (const g of b.genres || []) byName.set(g.name, [...(byName.get(g.name) || []), b]);
    }
    return [...byName.entries()]
      .map(([name, members]) => ({
        name,
        total: members.length,
        read: members.filter((b) => b.status === 'read').length,
        cover: members.find((b) => b.cover_url)?.cover_url || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [books]);

  const q = query.trim().toLowerCase();
  const visible = q ? genreRows.filter((g) => g.name.toLowerCase().includes(q)) : genreRows;

  return (
    <div>
      <PageHeader title="Genres" subtitle="Every genre in your library." back={{ to: '/shelves', label: 'Shelves' }} />

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your genres…</div>}

      {!loading && !error && (
        <>
          {genreRows.length > 0 && (
            <input
              className="input author-search"
              type="search"
              placeholder="Search genres…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="shelf-list">
            {genreRows.length === 0 && <div className="empty-hint">No genres yet — add one when editing a book.</div>}
            {genreRows.length > 0 && visible.length === 0 && <div className="empty-hint">No genres match "{query}".</div>}
            {visible.map((g) => (
              <ShelfRow
                key={g.name}
                label={g.name}
                icon={Tag}
                cover={g.cover}
                subtitle={`${g.total} ${g.total === 1 ? 'book' : 'books'} · ${g.read} read`}
                onClick={() => navigate(`/genres/${encodeURIComponent(g.name)}`)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
