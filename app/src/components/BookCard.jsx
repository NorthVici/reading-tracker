import { useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, ChevronDown, ChevronUp } from 'lucide-react';
import { STATUS_ICON, STATUS_LABEL, dateLine } from '../bookDisplay.js';
import BookCover from './BookCover.jsx';
import { rememberScroll } from '../useScrollRestore.js';

// A book as one clean row: cover (with a "#N" badge for series books), bold
// title, author, a muted when/progress line, and a status icon on the right.
// Shared by every book list (shelves, wishlist, purchased, to-read-next,
// series, library search).
//
// reorder is { onUp, onDown } (either null at the ends of the list) — only
// ShelfPage's unfiltered "TBR order" view passes it, and a small up/down
// arrow pair then replaces the status icon. (Was drag-to-reorder with
// dnd-kit until 2026-11-09; the user found dragging unreliable.)
// hideSeries drops the series-name
// line where the page is already that series. hideStatus drops the status
// icon and the "To Read"-style fallback text on pages where every row has the
// same status (a status shelf), where they just repeat the page title.
// note is an optional extra muted line under the author (the Decades view
// shows "First published 1897").
export default function BookCard({ book, reorder, hideSeries = false, hideStatus = false, note = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const pct = book.total_pages ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100)) : null;
  const inProgress = pct !== null && (book.status === 'reading' || book.status === 'paused');
  const StatusIcon = STATUS_ICON[book.status] || Bookmark;
  const dateText = dateLine(book, { fallbackToStatus: !hideStatus });

  return (
    <div className="book-row-wrap">
      <button
        type="button"
        className="book-row"
        onClick={() => {
          rememberScroll(location.pathname);
          navigate(`/books/${book.id}`, { state: { from: location.pathname } });
        }}
      >
        <span className="book-row-cover">
          <BookCover src={book.cover_url} title={book.title} size="sm" placeholderClassName="book-row-nocover" lazy />
          {book.series_position != null && <span className="book-row-num">#{book.series_position}</span>}
        </span>

        <span className="book-row-text">
          <span className="book-row-title">{book.title}</span>
          {book.author && <span className="book-row-author">{book.author}</span>}
          {note && <span className="book-row-meta">{note}</span>}
          {book.series_name && !hideSeries && <span className="book-row-meta">{book.series_name}</span>}
          {inProgress ? (
            <>
              <span className="progress-track">
                <span className="progress-fill" style={{ width: `${pct}%` }} />
              </span>
              <span className="book-row-meta">
                {book.current_page} / {book.total_pages} pages ({pct}%)
              </span>
            </>
          ) : (
            dateText && <span className="book-row-meta">{dateText}</span>
          )}
          {book.rating ? (
            <span className="stars book-row-stars">
              {'★'.repeat(book.rating)}
              {'☆'.repeat(5 - book.rating)}
            </span>
          ) : null}
        </span>

        {!reorder && !hideStatus && (
          <StatusIcon
            size={22}
            strokeWidth={2}
            className={`book-row-status${book.status === 'read' ? ' is-read' : ''}`}
            aria-label={STATUS_LABEL[book.status]}
          />
        )}
      </button>

      {reorder && (
        <div className="reorder-arrows">
          <button
            type="button"
            className="reorder-btn"
            onClick={reorder.onUp}
            disabled={!reorder.onUp}
            aria-label={`Move ${book.title} up`}
          >
            <ChevronUp size={18} strokeWidth={2.5} />
          </button>
          <button
            type="button"
            className="reorder-btn"
            onClick={reorder.onDown}
            disabled={!reorder.onDown}
            aria-label={`Move ${book.title} down`}
          >
            <ChevronDown size={18} strokeWidth={2.5} />
          </button>
        </div>
      )}
    </div>
  );
}
