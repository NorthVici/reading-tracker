import { useEffect, useState } from 'react';
import BulkEditModal from './BulkEditModal.jsx';

// The small "Select" button beside a list's book count. Opens bulk edit for the
// books in that list, then briefly says how many were updated in its place.
export default function BulkEditButton({ books, onDone }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [message]);

  if (books.length === 0) return null;

  return (
    <>
      {message ? (
        <span className="bulk-done" role="status">
          {message}
        </span>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm bulk-open" onClick={() => setOpen(true)}>
          Select
        </button>
      )}
      {open && (
        <BulkEditModal
          books={books}
          onClose={() => setOpen(false)}
          onDone={(count) => {
            setOpen(false);
            setMessage(`Updated ${count} ${count === 1 ? 'book' : 'books'}`);
            onDone?.();
          }}
        />
      )}
    </>
  );
}
