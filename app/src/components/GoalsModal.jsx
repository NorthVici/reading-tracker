import { useState } from 'react';
import { api } from '../api.js';

export default function GoalsModal({ year, goals, genreOptions = [], onClose, onChanged }) {
  const annualGoal = goals.find((g) => g.type === 'total_books');
  const genreGoals = goals.filter((g) => g.type === 'genre');

  const [annualTarget, setAnnualTarget] = useState(annualGoal?.target ?? '');
  const [genreName, setGenreName] = useState('');
  const [genreTarget, setGenreTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function handleAnnualSave(e) {
    e.preventDefault();
    if (!annualTarget || Number(annualTarget) <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await api.saveGoal({ year, type: 'total_books', target: Number(annualTarget) });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddGenreGoal(e) {
    e.preventDefault();
    if (!genreName.trim() || !genreTarget || Number(genreTarget) <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await api.saveGoal({ year, type: 'genre', genre_name: genreName.trim(), target: Number(genreTarget) });
      setGenreName('');
      setGenreTarget('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(goal) {
    await api.deleteGoal(goal.id);
    onChanged();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Reading Goals for {year}</h2>

        <form onSubmit={handleAnnualSave} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div className="field" style={{ marginBottom: 0, flex: 1 }}>
            <label htmlFor="annual_target">Annual reading challenge (books)</label>
            <input
              id="annual_target"
              type="number"
              min="1"
              className="input"
              value={annualTarget}
              onChange={(e) => setAnnualTarget(e.target.value)}
              placeholder="e.g. 24"
            />
          </div>
          <button className="btn" type="submit" disabled={saving}>
            Save
          </button>
        </form>

        <div className="section-title">Genre challenges</div>
        {genreGoals.length === 0 && <p className="empty-hint">No genre challenges yet.</p>}
        <ul className="log-list">
          {genreGoals.map((g) => (
            <li key={g.id}>
              <span>
                {g.genre_name}: {g.count} / {g.target}
              </span>
              <button className="btn btn-danger btn-sm" onClick={() => handleDelete(g)}>
                Delete
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={handleAddGenreGoal} style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <input
            className="input"
            list="goal-genre-options"
            placeholder="Genre (e.g. Nonfiction)"
            value={genreName}
            onChange={(e) => setGenreName(e.target.value)}
            style={{ flex: '2 1 160px' }}
          />
          <datalist id="goal-genre-options">
            {genreOptions.map((g) => (
              <option key={g.id} value={g.name} />
            ))}
          </datalist>
          <input
            type="number"
            min="1"
            className="input"
            placeholder="Target"
            value={genreTarget}
            onChange={(e) => setGenreTarget(e.target.value)}
            style={{ flex: '1 1 80px' }}
          />
          <button className="btn btn-secondary" type="submit" disabled={saving}>
            Add
          </button>
        </form>

        {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: 10 }}>{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
