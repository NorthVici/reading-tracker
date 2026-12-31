import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { todayLocal } from '../dates.js';
import { LENGTH_OPTIONS, matchesFilters, NO_FILTERS, pickRandom } from '../pickForMe.js';
import { sortBooks } from '../sort.js';
import { startReadingPatch } from '../startDate.js';
import BookCover from './BookCover.jsx';

const uniqueSorted = (names) => [...new Set(names)].sort((a, b) => a.localeCompare(b));

function describe(book) {
  const series = book.series_name
    ? `${book.series_name}${book.series_position != null ? ` #${book.series_position}` : ''}`
    : null;
  return [book.total_pages ? `${book.total_pages} pages` : null, series].filter(Boolean).join(' · ');
}

// Chooses a random To Read book, optionally narrowed by length, genre, format or
// owned. "Pick again" works through every match before any of them repeats.
export default function PickForMeModal({ onClose, onChanged }) {
  const navigate = useNavigate();
  const [books, setBooks] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [picked, setPicked] = useState(null);
  const [seenIds, setSeenIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  useEffect(() => {
    api
      .getBooks({ status: 'to_read' })
      .then(setBooks)
      .catch((err) => setNote(err.message));
  }, []);

  if (!books) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          {note ? <div className="error-box">{note}</div> : <div className="loading">Loading…</div>}
        </div>
      </div>
    );
  }

  const genres = uniqueSorted(books.flatMap((b) => (b.genres || []).map((g) => g.name)));
  const formats = uniqueSorted(books.map((b) => b.format).filter(Boolean));
  const matching = books.filter((b) => matchesFilters(b, filters));
  const withoutPages = filters.length ? books.filter((b) => !b.total_pages).length : 0;

  function setFilter(field, value) {
    setFilters((f) => ({ ...f, [field]: value }));
    setPicked(null);
    setSeenIds([]);
    setNote(null);
  }

  function pickAgain() {
    const others = matching.filter((b) => b.id !== picked.id);
    if (others.length === 0) {
      setNote('This is the only book that matches.');
      return;
    }
    const unseen = others.filter((b) => !seenIds.includes(b.id));
    if (unseen.length > 0) {
      setSeenIds([...seenIds, picked.id]);
      setNote(null);
      setPicked(pickRandom(unseen));
    } else {
      setSeenIds([picked.id]);
      setNote("You've seen every match, so picks can repeat now.");
      setPicked(pickRandom(others));
    }
  }

  // Runs an action on the picked book, showing any error instead of closing.
  async function run(action) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(false);
    }
  }

  const startReading = () =>
    run(async () => {
      await api.updateBook(picked.id, startReadingPatch(picked, todayLocal()));
      onClose();
      navigate('/');
    });

  // Up next is the top of the To Read order, so this moves it to the front.
  const putInUpNext = () =>
    run(async () => {
      const others = sortBooks(books, 'priority').filter((b) => b.id !== picked.id);
      await api.reorderBooks([picked, ...others].map((b) => b.id));
      await onChanged?.();
      onClose();
    });

  function openPicked() {
    onClose();
    navigate(`/books/${picked.id}`);
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Pick my next read</h2>

        <div className="pick-filters">
          <select
            className="select"
            value={filters.length}
            aria-label="Length"
            onChange={(e) => setFilter('length', e.target.value)}
          >
            {LENGTH_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          {genres.length > 0 && (
            <select
              className="select"
              value={filters.genre}
              aria-label="Genre"
              onChange={(e) => setFilter('genre', e.target.value)}
            >
              <option value="">Any genre</option>
              {genres.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
          {formats.length > 1 && (
            <select
              className="select"
              value={filters.format}
              aria-label="Format"
              onChange={(e) => setFilter('format', e.target.value)}
            >
              <option value="">Any format</option>
              {formats.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <label className="pick-owned">
            <input type="checkbox" checked={filters.owned} onChange={(e) => setFilter('owned', e.target.checked)} />
            Only books I own
          </label>
        </div>

        <p className="pick-count">
          {matching.length} of {books.length} To Read {books.length === 1 ? 'book matches' : 'books match'}.
          {withoutPages > 0 &&
            ` ${withoutPages} without a page count ${withoutPages === 1 ? 'is' : 'are'} left out of length filters.`}
        </p>
        {note && <p className="pick-note">{note}</p>}

        {picked && (
          <div className="pick-result">
            <BookCover src={picked.cover_url} title={picked.title} author={picked.author} size="md" className="pick-cover" />
            <div className="pick-info">
              <div
                className="up-next-title pick-title"
                role="button"
                tabIndex={0}
                onClick={openPicked}
                onKeyDown={(e) => e.key === 'Enter' && openPicked()}
              >
                {picked.title}
              </div>
              {picked.author && <div className="up-next-sub">{picked.author}</div>}
              <div className="up-next-sub">{describe(picked)}</div>
            </div>
          </div>
        )}

        <div className="pick-actions">
          {picked ? (
            <>
              <button type="button" className="btn" onClick={startReading} disabled={busy}>
                Start reading
              </button>
              <button type="button" className="btn btn-secondary" onClick={pickAgain} disabled={busy}>
                Pick again
              </button>
              <button type="button" className="btn btn-secondary" onClick={putInUpNext} disabled={busy}>
                Put it in Up next
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => setPicked(pickRandom(matching))}
              disabled={matching.length === 0}
            >
              Pick for me
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
