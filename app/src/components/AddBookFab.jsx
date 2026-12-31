import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../api.js';
import BookFormModal from './BookFormModal.jsx';
import BookLookupModal from './BookLookupModal.jsx';

// A single floating entry point for adding a book, reachable without
// scrolling back to the top of a long shelf list. Opens the same
// lookup-first flow as the old header "Find & Add" button — its own
// "Skip — add manually" option already covers what the old separate
// "Add Book" button did, so this replaces both with one action.
export default function AddBookFab({
  genreOptions,
  shelfOptions,
  seriesOptions,
  formatOptions,
  onAdded,
  defaultStatus,
}) {
  const [showLookup, setShowLookup] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [prefill, setPrefill] = useState(null);

  // Lookup results never include a status (Open Library has no concept of
  // your shelves), so default to whichever shelf the FAB was opened from —
  // e.g. tapping + on the Read shelf shouldn't drop the new book onto To Read.
  const formInitialValues = prefill
    ? { ...prefill, status: prefill.status || defaultStatus }
    : defaultStatus
      ? { status: defaultStatus }
      : null;

  return (
    <>
      <button type="button" className="fab" onClick={() => setShowLookup(true)} title="Add a book" aria-label="Add a book">
        <Plus size={26} strokeWidth={2.5} />
      </button>

      {showLookup && (
        <BookLookupModal
          onClose={() => setShowLookup(false)}
          onPick={async (result) => {
            // ISBN-lookup results already carry a description; search
            // results only carry a work `key` and fetch it lazily here,
            // right when actually picked — fetching it for every result in
            // a list of 8 up front would mostly go to waste. The lookup
            // modal stays on-screen through this brief fetch rather than
            // closing early, so there's no flash of neither modal showing.
            let enriched = result;
            if (result && !result.description && result.key) {
              try {
                const { description } = await api.lookupDescription(result.key);
                enriched = { ...result, description };
              } catch {
                // best effort — the form still opens fine without one
              }
            }
            setPrefill(enriched);
            setShowLookup(false);
            setShowForm(true);
          }}
          onQuickAdded={() => {
            setShowLookup(false);
            onAdded();
          }}
        />
      )}

      {showForm && (
        <BookFormModal
          initialValues={formInitialValues}
          genreOptions={genreOptions}
          shelfOptions={shelfOptions}
          seriesOptions={seriesOptions}
          formatOptions={formatOptions}
          onClose={() => {
            setShowForm(false);
            setPrefill(null);
          }}
          onSaved={() => {
            setShowForm(false);
            setPrefill(null);
            onAdded();
          }}
        />
      )}
    </>
  );
}
