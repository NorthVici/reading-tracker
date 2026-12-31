import { useEffect, useState } from 'react';
import { api } from '../api.js';

// Authors are free text on each book, so one person spelled two ways ("H.P. Lovecraft"
// and "H. P. Lovecraft") counts as two authors in Top authors and sorts apart. This
// lists every author with how many books they're on. Rename one — renaming to a name
// that already exists merges them — or tap the suggested merge when two spellings
// differ only in case, spacing or punctuation.
export default function ManageAuthorsModal({ onClose }) {
  const [authors, setAuthors] = useState(null);
  const [editing, setEditing] = useState(null); // the author name being renamed
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [onlyDupes, setOnlyDupes] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setAuthors(await api.listAuthors());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function rename(oldName, newName) {
    setBusy(true);
    setError(null);
    try {
      await api.renameAuthor(oldName, newName);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const dupeCount = (authors || []).filter((a) => a.similar.length > 0).length;
  const q = filter.trim().toLowerCase();
  const shown = (authors || []).filter(
    (a) => (!onlyDupes || a.similar.length > 0) && (!q || a.name.toLowerCase().includes(q))
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-tall" onClick={(e) => e.stopPropagation()}>
        <h2>Manage authors</h2>
        <div className="modal-scroll">
          <p className="empty-hint" style={{ marginTop: 0 }}>
            Fix a misspelling by renaming it — if that name already exists, the books are merged under it.
          </p>

          {dupeCount > 0 && (
            <button type="button" className="link-btn" onClick={() => setOnlyDupes((v) => !v)} style={{ marginBottom: 10 }}>
              {onlyDupes ? 'Show all authors' : `Show ${dupeCount} that look like duplicates`}
            </button>
          )}
          <input className="input" placeholder="Find an author…" value={filter} onChange={(e) => setFilter(e.target.value)} />

          {authors === null && !error && <p className="empty-hint">Loading…</p>}
          {authors && shown.length === 0 && <p className="empty-hint">No authors to show.</p>}

          <ul className="log-list" style={{ marginTop: 10 }}>
            {shown.map((a) => (
              <li key={a.name} style={{ flexWrap: 'wrap', gap: 8 }}>
                {editing === a.name ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      rename(a.name, draft);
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
                    <span style={{ minWidth: 0 }}>
                      {a.name} <span style={{ color: 'var(--text-muted)' }}>({a.book_count})</span>
                    </span>
                    <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {a.similar.map((other) => (
                        <button
                          key={other}
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => rename(a.name, other)}
                          title={`Change every "${a.name}" to "${other}"`}
                        >
                          Merge into {other}
                        </button>
                      ))}
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditing(a.name);
                          setDraft(a.name);
                        }}
                      >
                        Rename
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
  );
}
