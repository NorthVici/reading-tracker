import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigationType, useParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { api } from '../api.js';
import { sortBooks, SORT_OPTIONS_WITH_PRIORITY, SORT_OPTIONS_DEFAULT } from '../sort.js';
import BookCard from '../components/BookCard.jsx';
import AddBookFab from '../components/AddBookFab.jsx';
import BulkEditButton from '../components/BulkEditButton.jsx';
import BackButton from '../components/BackButton.jsx';
import PickForMeButton from '../components/PickForMeButton.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { isReturning, useRestoreScroll } from '../useScrollRestore.js';

const STATUS_INFO = {
  to_read: { label: 'To Read', description: "Your TBR pile — what's queued up next. Filter to owned books to see what you can start right now." },
  reading: { label: 'Reading', description: "Books you're currently in the middle of." },
  paused: { label: 'Paused', description: "Books you've set aside for now." },
  read: { label: 'Read', description: "Everything you've finished." },
  dnf: { label: 'Did Not Finish', description: "Books you decided not to finish." },
};

// Finished shelves read best newest-first by the date you finished; the TBR
// pile keeps your manual order; everything else is newest-added.
function defaultSortFor(status) {
  if (status === 'to_read') return 'priority';
  if (status === 'read' || status === 'dnf') return 'date_read';
  return 'date_added';
}

export default function ShelfPage() {
  const { status } = useParams();
  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [series, setSeries] = useState([]);
  const [formats, setFormats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Coming back from a book: restore the search / filters / sort the list had, and
  // (useRestoreScroll) the scroll position, instead of starting from scratch.
  const location = useLocation();
  const navType = useNavigationType();
  const [saved] = useState(() => {
    if (!isReturning(location, navType)) return null;
    try {
      return JSON.parse(sessionStorage.getItem(`shelfview:${status}`)) || null;
    } catch {
      return null;
    }
  });
  const [search, setSearch] = useState(saved?.search ?? '');
  const [genreFilter, setGenreFilter] = useState(saved?.genreFilter ?? '');
  const [shelfFilter, setShelfFilter] = useState(saved?.shelfFilter ?? '');
  const [seriesFilter, setSeriesFilter] = useState(saved?.seriesFilter ?? '');
  const [formatFilter, setFormatFilter] = useState(saved?.formatFilter ?? '');
  const [ownedOnly, setOwnedOnly] = useState(saved?.ownedOnly ?? false);
  const [sortOption, setSortOption] = useState(saved?.sortOption ?? defaultSortFor(status));
  const [showFilters, setShowFilters] = useState(saved?.showFilters ?? false);
  useRestoreScroll(!loading);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        `shelfview:${status}`,
        JSON.stringify({ search, genreFilter, shelfFilter, seriesFilter, formatFilter, ownedOnly, sortOption, showFilters })
      );
    } catch {
      // storage unavailable — the view just won't be remembered
    }
  }, [status, search, genreFilter, shelfFilter, seriesFilter, formatFilter, ownedOnly, sortOption, showFilters]);

  const info = STATUS_INFO[status];

  // Switching to a different shelf resets the sort. On first mount that must NOT
  // overwrite a sort restored from a previous visit.
  const lastStatus = useRef(null);
  useEffect(() => {
    if (lastStatus.current === status) return;
    const isMount = lastStatus.current === null;
    lastStatus.current = status;
    if (isMount && saved) return;
    setSortOption(defaultSortFor(status));
    setLoading(true);
  }, [status, saved]);

  async function loadAll() {
    setError(null);
    try {
      const [b, g, s, sr, f] = await Promise.all([
        api.getBooks({
          status,
          genre: genreFilter,
          shelf: shelfFilter,
          series: seriesFilter,
          format: formatFilter,
          owned: ownedOnly || undefined,
          search,
        }),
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, genreFilter, shelfFilter, seriesFilter, formatFilter, ownedOnly]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      loadAll();
    }, 300);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const filtersActive = Boolean(genreFilter || shelfFilter || seriesFilter || formatFilter || ownedOnly || search);
  const activeFilterCount = [genreFilter, shelfFilter, seriesFilter, formatFilter, ownedOnly].filter(Boolean).length;

  const sortedBooks = useMemo(() => sortBooks(books, sortOption), [books, sortOption]);

  // On the finished shelves sorted by date read, split the (long) list into
  // year sections — [['2026', [...]], ['2025', [...]], …, ['Date unknown', [...]]].
  // sortBooks already puts newest first and unfinished/undated last, so the
  // groups come out in the right order just by walking the list.
  const yearGroups = useMemo(() => {
    if (!((status === 'read' || status === 'dnf') && sortOption === 'date_read')) return null;
    const byYear = new Map();
    for (const b of sortedBooks) {
      const y = b.finish_date ? b.finish_date.slice(0, 4) : 'Date unknown';
      byYear.set(y, [...(byYear.get(y) || []), b]);
    }
    return [...byYear.entries()];
  }, [sortedBooks, status, sortOption]);

  // Up/down arrows on the unfiltered "TBR order" view swap a book with its
  // neighbour. Optimistic: reassigns priority = new index locally so the list
  // doesn't jump back while the request is in flight, then saves the whole
  // order via /books/reorder. On failure, reload rather than leave local state
  // out of step with what was actually saved.
  async function moveBook(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= sortedBooks.length) return;
    const next = [...sortedBooks];
    [next[index], next[target]] = [next[target], next[index]];
    const reordered = next.map((b, i) => ({ ...b, priority: i }));
    setBooks(reordered);
    try {
      await api.reorderBooks(reordered.map((b) => b.id));
    } catch (err) {
      setError(err.message);
      loadAll();
    }
  }

  if (!info) {
    return (
      <div>
        <div className="back-row"><BackButton to="/shelves" label="Shelves" /></div>
        <div className="error-box">Unknown shelf.</div>
      </div>
    );
  }

  const canReorder = status === 'to_read' && !filtersActive && sortOption === 'priority';
  const sortOptions = status === 'to_read' ? SORT_OPTIONS_WITH_PRIORITY : SORT_OPTIONS_DEFAULT;

  return (
    <div>
      <PageHeader title={info.label} subtitle={info.description} back={{ to: '/shelves', label: 'Shelves' }} />

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search title or author…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 160 }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
        >
          <SlidersHorizontal size={14} strokeWidth={2} />
          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </button>
      </div>

      {showFilters && (
        <div className="toolbar" style={{ marginTop: -12 }}>
          {status === 'to_read' && (
            <select className="select" value={ownedOnly ? 'owned' : ''} onChange={(e) => setOwnedOnly(e.target.value === 'owned')}>
              <option value="">Owned and not owned</option>
              <option value="owned">Owned only</option>
            </select>
          )}
          <select className="select" value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)}>
            <option value="">All genres</option>
            <option value="__none__">No genre</option>
            {genres.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name} ({g.book_count})
              </option>
            ))}
          </select>
          <select className="select" value={shelfFilter} onChange={(e) => setShelfFilter(e.target.value)}>
            <option value="">All custom shelves</option>
            {shelves.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name} ({s.book_count})
              </option>
            ))}
          </select>
          {series.length > 0 && (
            <select className="select" value={seriesFilter} onChange={(e) => setSeriesFilter(e.target.value)}>
              <option value="">All series</option>
              {series.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.book_count})
                </option>
              ))}
            </select>
          )}
          {formats.length > 0 && (
            <select className="select" value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)}>
              <option value="">All formats</option>
              {formats.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name} ({f.book_count})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {!loading && !error && (
        <div className="list-meta">
          <span className="list-meta-count">
            {sortedBooks.length} {sortedBooks.length === 1 ? 'book' : 'books'}
            {status === 'to_read' && sortedBooks.length > 0 && <PickForMeButton onChanged={loadAll} />}
            <BulkEditButton books={sortedBooks} onDone={loadAll} />
          </span>
          <select
            className="select select-compact"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value)}
            aria-label="Sort books"
          >
            {sortOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                Sort: {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {yearGroups && yearGroups.length > 1 && (
        <div className="year-jump" role="navigation" aria-label="Jump to year">
          {yearGroups.map(([year]) => (
            <button
              key={year}
              type="button"
              className="year-chip"
              onClick={() => document.getElementById(`year-${year}`)?.scrollIntoView({ block: 'start' })}
            >
              {year}
            </button>
          ))}
        </div>
      )}

      {error && <div className="error-box">{error}</div>}
      {loading && !error && <div className="loading">Loading…</div>}

      {!loading && !error && (
        <div className="column" style={{ maxWidth: 480 }}>
          {sortedBooks.length === 0 && <div className="empty-hint">No books here yet</div>}
          {status === 'to_read' && sortOption === 'priority' && filtersActive && sortedBooks.length > 1 && (
            <div className="empty-hint">Clear filters to reorder your TBR pile.</div>
          )}
          {status === 'to_read' && sortOption !== 'priority' && sortedBooks.length > 1 && (
            <div className="empty-hint">Switch to "TBR order" to reorder your TBR pile.</div>
          )}
          {canReorder ? (
            sortedBooks.map((book, i) => (
              <BookCard
                key={book.id}
                book={book}
                reorder={{
                  onUp: i > 0 ? () => moveBook(i, -1) : null,
                  onDown: i < sortedBooks.length - 1 ? () => moveBook(i, 1) : null,
                }}
              />
            ))
          ) : yearGroups ? (
            yearGroups.map(([year, group]) => (
              <section key={year} id={`year-${year}`} className="year-group">
                <div className="year-heading">
                  <span>{year}</span>
                  <span className="year-count">
                    {group.length} {group.length === 1 ? 'book' : 'books'}
                  </span>
                </div>
                {group.map((book) => (
                  <BookCard key={book.id} book={book} hideStatus />
                ))}
              </section>
            ))
          ) : (
            sortedBooks.map((book) => <BookCard key={book.id} book={book} hideStatus />)
          )}
        </div>
      )}

      <AddBookFab
        genreOptions={genres}
        shelfOptions={shelves}
        seriesOptions={series}
        formatOptions={formats}
        defaultStatus={status}
        onAdded={loadAll}
      />
    </div>
  );
}
