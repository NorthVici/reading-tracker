import { useEffect, useState } from 'react';
import { api } from '../api.js';
import BookCard from './BookCard.jsx';

// Searches the whole library regardless of status/shelf — the per-shelf
// search on ShelfPage only ever covers one status at a time, so there was
// no single place to answer "do I have this book at all", which matters
// most exactly when you're out with the phone and can't remember which
// shelf you filed something under.
export default function LibrarySearchModal({ onClose, initialQuery = '', onResultOpened }) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const timeout = setTimeout(() => {
      api
        .getBooks({ search: q })
        .then((books) => setResults(books))
        .finally(() => {
          setLoading(false);
          setSearched(true);
        });
    }, 300);
    return () => clearTimeout(timeout);
  }, [query]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-tall" onClick={(e) => e.stopPropagation()}>
        <h2>Search Your Library</h2>
        <div className="modal-scroll">
          <input
            className="input"
            placeholder="Search title or author…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />

          {loading && <div className="loading">Searching…</div>}
          {!loading && searched && results.length === 0 && (
            <div className="empty-hint" style={{ marginTop: 14 }}>
              No books match "{query}".
            </div>
          )}
          {!loading && results.length > 0 && (
            <div className="column" style={{ marginTop: 14 }}>
              {results.map((book) => (
                <div
                  key={book.id}
                  onClick={() => {
                    onResultOpened?.(query);
                    onClose();
                  }}
                >
                  <BookCard book={book} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
