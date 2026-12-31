import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookCheck,
  BookOpen,
  BookX,
  Bookmark,
  CalendarRange,
  Heart,
  Layers,
  Pause,
  PenLine,
  Star,
  Tag,
  Wallet,
} from 'lucide-react';
import { api } from '../api.js';
import ManageShelvesModal from '../components/ManageShelvesModal.jsx';
import AddBookFab from '../components/AddBookFab.jsx';
import ShelfRow from '../components/ShelfRow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { splitAuthors } from '../authorNames.js';
import { decadeOf } from '../bookGroups.js';

const COLUMNS = [
  { key: 'wishlist', label: 'Wishlist', path: '/wishlist', icon: Heart },
  { key: 'to_read', label: 'To Read', path: '/shelves/to_read', icon: Bookmark },
  { key: 'reading', label: 'Reading', path: '/shelves/reading', icon: BookOpen },
  { key: 'paused', label: 'Paused', path: '/shelves/paused', icon: Pause },
  { key: 'read', label: 'Read', path: '/shelves/read', icon: BookCheck },
  { key: 'dnf', label: 'Did Not Finish', path: '/shelves/dnf', icon: BookX },
];

function bookCount(n) {
  return `${n} ${n === 1 ? 'book' : 'books'}`;
}

// Derived views (not a `status`, so they don't fit the COLUMNS list above)
// that were previously only reachable via links on Home — surfaced here too
// since Shelves is a bottom-nav tab and Home isn't the only page people land
// on. `subtitle` is computed from the same already-fetched `books` and
// `series` arrays as the COLUMNS rows, no extra request.
const MORE_VIEWS = [
  {
    key: 'series',
    label: 'Series',
    path: '/series',
    icon: Layers,
    subtitle: (books, series) => `${series.length} series`, // "series" is its own plural
  },
  {
    key: 'authors',
    label: 'Authors',
    path: '/authors',
    icon: PenLine,
    subtitle: (books) => {
      const n = new Set(books.flatMap((b) => splitAuthors(b.author))).size;
      return `${n} ${n === 1 ? 'author' : 'authors'}`;
    },
  },
  {
    key: 'genres',
    label: 'Genres',
    path: '/genres',
    icon: Tag,
    subtitle: (books) => {
      const n = new Set(books.flatMap((b) => (b.genres || []).map((g) => g.name))).size;
      return `${n} ${n === 1 ? 'genre' : 'genres'}`;
    },
  },
  {
    key: 'ratings',
    label: 'Ratings',
    path: '/ratings',
    icon: Star,
    subtitle: (books) => `${bookCount(books.filter((b) => b.rating).length)} rated`,
  },
  {
    key: 'decades',
    label: 'Decades',
    path: '/decades',
    icon: CalendarRange,
    subtitle: (books) => {
      const n = new Set(books.map(decadeOf).filter((d) => d != null)).size;
      return `${n} ${n === 1 ? 'decade' : 'decades'}`;
    },
  },
  {
    key: 'purchased',
    label: 'Purchased Books',
    path: '/purchased',
    icon: Wallet,
    subtitle: (books) => bookCount(books.filter((b) => b.purchases.length > 0).length),
  },
];

export default function Shelves() {
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [series, setSeries] = useState([]);
  const [formats, setFormats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showShelfManager, setShowShelfManager] = useState(false);

  async function loadAll() {
    setError(null);
    try {
      const [b, g, s, sr, f] = await Promise.all([
        api.getBooks({}),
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
    loadAll();
  }, []);

  return (
    <div>
      <PageHeader title="Your Shelves" subtitle="Track what you're reading, what's next, and what you've finished." />

      <button className="btn btn-secondary btn-sm" onClick={() => setShowShelfManager(true)} style={{ marginBottom: 18 }}>
        Manage custom shelves
      </button>

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading your library…</div>}

      {!loading && !error && (
        <div className="shelf-list">
          {COLUMNS.map((col) => (
            <ShelfRow
              key={col.key}
              label={col.label}
              icon={col.icon}
              subtitle={bookCount(books.filter((b) => b.status === col.key).length)}
              onClick={() => navigate(col.path)}
            />
          ))}

          <div className="shelf-list-label">More views</div>
          {MORE_VIEWS.map((view) => (
            <ShelfRow
              key={view.key}
              label={view.label}
              icon={view.icon}
              subtitle={view.subtitle(books, series)}
              onClick={() => navigate(view.path)}
            />
          ))}
        </div>
      )}

      {showShelfManager && (
        <ManageShelvesModal
          shelves={shelves}
          onClose={() => setShowShelfManager(false)}
          onChanged={loadAll}
        />
      )}

      <AddBookFab
        genreOptions={genres}
        shelfOptions={shelves}
        seriesOptions={series}
        formatOptions={formats}
        onAdded={loadAll}
      />
    </div>
  );
}
