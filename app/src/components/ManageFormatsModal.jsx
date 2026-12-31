import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ConfirmModal from './ConfirmModal.jsx';

// Formats (Physical, Ebook, …) are free text on each book, so a typo shows up as a
// format of its own in the filters and in Stats ("Avg days to finish by format").
// This lists every format with how many books use it, and lets you rename one —
// renaming to an existing name merges them — or clear it from those books.
export default function ManageFormatsModal({ onClose }) {
  const [formats, setFormats] = useState(null);
  const [editing, setEditing] = useState(null); // the format being renamed
  const [draft, setDraft] = useState('');
  const [pendingClear, setPendingClear] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setFormats(await api.getFormats());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function apply(oldName, newName) {
    setBusy(true);
    setError(null);
    try {
      await api.renameFormat(oldName, newName);
      setEditing(null);
      setPendingClear(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>Manage formats</h2>
          <p className="empty-hint" style={{ marginTop: 0 }}>
            Fix a typo by renaming it to the right format — if that format already exists, the books are merged into it.
          </p>

          {formats === null && !error && <p className="empty-hint">Loading…</p>}
          {formats?.length === 0 && <p className="empty-hint">No formats set on any book yet.</p>}

          <ul className="log-list">
            {(formats || []).map((f) => (
              <li key={f.name} style={{ flexWrap: 'wrap', gap: 8 }}>
                {editing === f.name ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      apply(f.name, draft);
                    }}
                    style={{ display: 'flex', gap: 8, width: '100%' }}
                  >
                    <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus style={{ flex: 1 }} />
                    <button className="btn btn-sm" type="submit" disabled={busy || !draft.trim()}>
                      Save
                    </button>
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <span>
                      {f.name} <span style={{ color: 'var(--text-muted)' }}>({f.book_count})</span>
                    </span>
                    <span style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditing(f.name);
                          setDraft(f.name);
                        }}
                      >
                        Rename
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => setPendingClear(f)}>
                        Clear
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>

          {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>

      {pendingClear && (
        <ConfirmModal
          title="Clear this format?"
          message={`Remove "${pendingClear.name}" from ${pendingClear.book_count} ${pendingClear.book_count === 1 ? 'book' : 'books'}? The books themselves aren't deleted, they just won't have a format.`}
          confirmLabel="Clear"
          onCancel={() => setPendingClear(null)}
          onConfirm={() => apply(pendingClear.name, '')}
        />
      )}
    </>
  );
}
