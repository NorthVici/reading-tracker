import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play } from 'lucide-react';
import { api } from '../api.js';
import { todayLocal } from '../dates.js';
import { nextInSeries, skipSuggestion } from '../nextInSeries.js';
import { startReadingPatch } from '../startDate.js';
import BookCard from './BookCard.jsx';
import BookCover from './BookCover.jsx';
import BookFormModal from './BookFormModal.jsx';

function UpNextBook({ book, tag, subtitle, onStart, disabled }) {
  const navigate = useNavigate();
  const open = () => navigate(`/books/${book.id}`);
  return (
    <div className="up-next-card">
      <div className="up-next-link" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()}>
        <BookCover src={book.cover_url} title={book.title} author={book.author} size="sm" className="up-next-cover" />
        <div className="up-next-body">
          <span className="up-next-tag">{tag}</span>
          <div className="up-next-title">{book.title}</div>
          <div className="up-next-sub">{subtitle}</div>
        </div>
      </div>
      <button
        type="button"
        className="btn btn-sm up-next-btn"
        onClick={onStart}
        disabled={disabled}
        aria-label={`Start reading ${book.title}`}
      >
        <Play size={13} strokeWidth={2.5} />
        Start
      </button>
    </div>
  );
}

// A gap in a series: the book isn't in the library, so offer to add it.
function UpNextMissing({ suggestion, onAdd }) {
  const { series, position, after } = suggestion;
  return (
    <div className="up-next-card">
      <div className="up-next-link">
        <div className="up-next-missing">#{position}</div>
        <div className="up-next-body">
          <span className="up-next-tag">Next in series</span>
          <div className="up-next-title">
            {series} #{position}
          </div>
          <div className="up-next-sub">Not on your shelves · after {after.title}</div>
        </div>
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-sm up-next-btn"
        onClick={onAdd}
        aria-label={`Add ${series} #${position} to To Read`}
      >
        + Add
      </button>
    </div>
  );
}

// Home's "Up next": the top of To Read and, when there is one, the next book in a
// series finished lately. `top` is null when there's nothing to show for To Read
// (or Home is already offering it as the "Start …" button).
export default function UpNext({ top, onStartTop, busy, reload, flash }) {
  const [suggestion, setSuggestion] = useState(null);
  const [starting, setStarting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0); // bumped to look for a suggestion again
  const refresh = () => setVersion((v) => v + 1);

  useEffect(() => {
    let current = true;
    api
      .getBooks({})
      .then((books) => current && setSuggestion(nextInSeries(books, top)))
      .catch(() => current && setSuggestion(null));
    return () => {
      current = false;
    };
    // `top` is a new object on every Home reload; only a different book matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top?.id, version]);

  async function startSuggested() {
    const { book } = suggestion;
    setStarting(true);
    try {
      await api.updateBook(book.id, startReadingPatch(book, todayLocal()));
      await reload();
      flash(`Started "${book.title}"`);
      refresh();
    } catch (err) {
      flash(err.message);
    } finally {
      setStarting(false);
    }
  }

  function skip() {
    skipSuggestion(suggestion);
    setSuggestion(null);
    refresh();
  }

  if (!suggestion) {
    if (!top) return null;
    return (
      <>
        <div className="shelf-list-label home-label">Up next</div>
        <BookCard book={top} hideStatus />
        <button type="button" className="btn btn-secondary btn-sm home-start-btn" onClick={onStartTop} disabled={busy}>
          <Play size={13} strokeWidth={2.5} />
          Start reading
        </button>
      </>
    );
  }

  const disabled = busy || starting;
  return (
    <>
      <div className="shelf-list-label home-label up-next-label">
        Up next
        <button type="button" className="up-next-skip" onClick={skip}>
          Skip this one
        </button>
      </div>
      <div className="up-next-list">
        {top && <UpNextBook book={top} tag="Top of To Read" subtitle={top.author} onStart={onStartTop} disabled={disabled} />}
        {suggestion.book ? (
          <UpNextBook
            book={suggestion.book}
            tag="Next in series"
            subtitle={`${suggestion.book.series_name} #${suggestion.position}`}
            onStart={startSuggested}
            disabled={disabled}
          />
        ) : (
          <UpNextMissing suggestion={suggestion} onAdd={() => setAdding(true)} />
        )}
      </div>
      {adding && (
        <BookFormModal
          initialValues={{
            title: '',
            author: suggestion.after.author || '',
            status: 'to_read',
            series_name: suggestion.series,
            series_position: suggestion.position,
          }}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await reload();
            refresh();
            flash('Added to To Read');
          }}
        />
      )}
    </>
  );
}
