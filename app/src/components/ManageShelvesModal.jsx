import { useState } from 'react';
import { api } from '../api.js';
import ConfirmModal from './ConfirmModal.jsx';

export default function ManageShelvesModal({ shelves, onClose, onChanged }) {
  const [newName, setNewName] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.createShelf(newName.trim());
      setNewName('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    await api.deleteShelf(pendingDelete.id);
    setPendingDelete(null);
    onChanged();
  }

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>Manage Shelves</h2>

          {shelves.length === 0 && <p className="empty-hint">No custom shelves yet.</p>}

          <ul className="log-list">
            {shelves.map((s) => (
              <li key={s.id}>
                <span>
                  {s.name} <span style={{ color: 'var(--text-muted)' }}>({s.book_count})</span>
                </span>
                <button className="btn btn-danger btn-sm" onClick={() => setPendingDelete(s)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>

          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8, marginTop: 18 }}>
            <input
              className="input"
              placeholder="New shelf name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn" type="submit" disabled={saving}>
              Add
            </button>
          </form>
          {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>

      {pendingDelete && (
        <ConfirmModal
          title="Delete this shelf?"
          message={`Delete the "${pendingDelete.name}" shelf? Books on it won't be deleted, just unshelved.`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </>
  );
}
