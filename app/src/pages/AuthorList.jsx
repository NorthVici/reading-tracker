import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PenLine } from 'lucide-react';
import { api } from '../api.js';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { authorSortKey, splitAuthors } from '../authorNames.js';
import { useReturningState } from '../useScrollRestore.js';

// Every author in the library, one row each (the Series list's twin), sorted
// by surname, with a cover from one of their books as the tile. Grouped
// client-side from the full book list, splitting co-authors, so each row can
// show "N books · X read" without extra requests.
export default function AuthorList() {
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useReturningState('authors-search', '');

  useEffect(() => {
    api
      .getBooks({})
      .then(setBooks)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const authorRows = useMemo(() => {
    const byName = new Map();
    for (const b of books) {
      for (const name of splitAuthors(b.author)) byName.set(name, [...(byName.get(name) || []), b]);
    }
    return [...byName.entries()]
      .map(([name, members]) => ({
        name,
        total: members.length,
        read: members.filter((b) => b.status === 'read').length,
        cover: members.find((b) => b.cover_url)?.cover_url || null,
      }))
      .sort((a, b) => authorSortKey(a.name).localeCompare(authorSortKey(b.name)));
  }, [books]);

  const q = query.trim().toLowerCase();
  const visible = q ? authorRows.filter((a) => a.name.toLowerCase().includes(q)) : authorRows;

  return (
    <div>
      <PageHeader title="Authors" subtitle="Every author in your library." back={{ to: '/shelves', label: 'Shelves' }} />

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your authors…</div>}

      {!loading && !error && (
        <>
          {authorRows.length > 0 && (
            <input
              className="input author-search"
              type="search"
              placeholder="Search authors…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="shelf-list">
            {authorRows.length === 0 && <div className="empty-hint">No authors yet — add a book to see it here.</div>}
            {authorRows.length > 0 && visible.length === 0 && <div className="empty-hint">No authors match "{query}".</div>}
            {visible.map((a) => (
              <ShelfRow
                key={a.name}
                label={a.name}
                icon={PenLine}
                cover={a.cover}
                subtitle={`${a.total} ${a.total === 1 ? 'book' : 'books'} · ${a.read} read`}
                onClick={() => navigate(`/authors/${encodeURIComponent(a.name)}`)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
