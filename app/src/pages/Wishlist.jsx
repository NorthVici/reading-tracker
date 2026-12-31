import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../api.js';
import { sortBooks, SORT_OPTIONS_DEFAULT } from '../sort.js';
import BookCard from '../components/BookCard.jsx';
import BookFormModal from '../components/BookFormModal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useRestoreScroll, useReturningState } from '../useScrollRestore.js';

export default function Wishlist() {
  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [series, setSeries] = useState([]);
  const [formats, setFormats] = useState([]);
  const [loading, setLoading] = useState(true);
  useRestoreScroll(!loading);
  const [error, setError] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [sortOption, setSortOption] = useReturningState('wishlist-sort', 'date_added');

  const sortedBooks = useMemo(() => sortBooks(books, sortOption), [books, sortOption]);

  async function load() {
    setError(null);
    try {
      const [b, g, s, sr, f] = await Promise.all([
        api.getBooks({ status: 'wishlist' }),
        api.getGenres(),
        api.getShelves(),
        api.getSeries(),
        api.getFormats(),
      ]);
      setBooks(b);
      setGenres(g);
      setShelves(s);
      setSeries(sr);
      setFormats(f);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader title="Wishlist" subtitle="Books you're waiting on — not out yet, or not in your hands yet." back={{ to: '/', label: 'Home' }}>
          <button className="btn" onClick={() => setShowForm(true)}>
            <Plus size={16} strokeWidth={2} />
            Add to Wishlist
          </button>
      </PageHeader>

      {books.length > 1 && (
        <div className="toolbar">
          <select className="select" value={sortOption} onChange={(e) => setSortOption(e.target.value)}>
            {SORT_OPTIONS_DEFAULT.map((opt) => (
              <option key={opt.key} value={opt.key}>
                Sort: {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your wishlist…</div>}

      {!loading && !error && (
        <div className="column" style={{ maxWidth: 420 }}>
          {sortedBooks.length === 0 && <div className="empty-hint">Nothing on your wishlist yet.</div>}
          {sortedBooks.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}

      {showForm && (
        <BookFormModal
          initialValues={{ status: 'wishlist' }}
          genreOptions={genres}
          shelfOptions={shelves}
          seriesOptions={series}
          formatOptions={formats}
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false);
            load();
          }}
        />
      )}
    </div>
  );
}
