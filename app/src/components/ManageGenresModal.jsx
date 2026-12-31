import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmModal from './ConfirmModal.jsx';
import { STATUS_LABEL } from '../bookDisplay.js';

// Genres are free text on each book, so a typo creates a genre of its own (it
// shows up in the filter, the genre chart and genre goals). This lists every genre
// with its book count and lets you rename one — renaming to an existing genre
// merges the two — or delete it (the books stay, they just lose that genre).
export default function ManageGenresModal({ onClose }) {
  const navigate = useNavigate();
  const [genres, setGenres] = useState(null);
  const [ungenred, setUngenred] = useState([]); // books with no genre at all
  const [showUngenred, setShowUngenred] = useState(false);
  const [editing, setEditing] = useState(null); // id of the genre being renamed
  const [draft, setDraft] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setGenres(await api.getGenres());
      setUngenred(await api.getBooks({ genre: '__none__' }));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(null);
      setPendingDelete(null);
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
        <div className="modal modal-tall" onClick={(e) => e.stopPropagation()}>
          <h2>Manage genres</h2>
          <div className="modal-scroll">
          <p className="empty-hint" style={{ marginTop: 0 }}>
            Fix a typo by renaming it to the right genre — if that genre already exists, the books are merged into it.
          </p>

          {ungenred.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <button type="button" className="link-btn" onClick={() => setShowUngenred((v) => !v)}>
                {ungenred.length} {ungenred.length === 1 ? 'book has' : 'books have'} no genre — {showUngenred ? 'hide' : 'show'}
              </button>
              {showUngenred && (
                <ul className="log-list" style={{ marginTop: 6 }}>
                  {ungenred.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        className="link-btn"
                        style={{ textAlign: 'left' }}
                        onClick={() => {
                          onClose();
                          navigate(`/books/${b.id}`, { state: { from: '/settings' } });
                        }}
                      >
                        {b.title}
                      </button>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{STATUS_LABEL[b.status] || b.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {genres === null && !error && <p className="empty-hint">Loading…</p>}
          {genres?.length === 0 && <p className="empty-hint">No genres yet.</p>}

          <ul className="log-list">
            {(genres || []).map((gen) => (
              <li key={gen.id} style={{ flexWrap: 'wrap', gap: 8 }}>
                {editing === gen.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(() => api.renameGenre(gen.id, draft));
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
                      {gen.name} <span style={{ color: 'var(--text-muted)' }}>({gen.book_count})</span>
                    </span>
                    <span style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditing(gen.id);
                          setDraft(gen.name);
                        }}
                      >
                        Rename
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => setPendingDelete(gen)}>
                        Delete
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>

          {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}
          </div>

          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>

      {pendingDelete && (
        <ConfirmModal
          title="Delete this genre?"
          message={`Delete the "${pendingDelete.name}" genre? The ${pendingDelete.book_count} ${pendingDelete.book_count === 1 ? 'book' : 'books'} on it won't be deleted, they just lose this genre.`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => run(() => api.deleteGenre(pendingDelete.id))}
        />
      )}
    </>
  );
}
