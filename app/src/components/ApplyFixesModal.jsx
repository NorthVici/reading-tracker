import { useRef, useState } from 'react';
import { api } from '../api.js';
import { describeFixes } from '../localdb/routes/fixes.js';

// Merges a "data fixes" file (corrected first-published years, descriptions and
// series) into the library. Nothing is replaced: see localdb/routes/fixes.js for the
// guards.

// "3 years, 12 descriptions and 1 series" — only the non-zero parts.
function joinCounts(parts) {
  const words = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many || `${one}s`}`);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] || '';
}
export default function ApplyFixesModal({ onClose }) {
  const [patch, setPatch] = useState(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const parsed = JSON.parse(await file.text());
      if (!describeFixes(parsed)) throw new Error("This file doesn't look like a Reading Tracker fixes file.");
      setPatch(parsed);
      setFileName(file.name);
    } catch (err) {
      setPatch(null);
      setError(err.message.includes('JSON') ? "That file isn't valid JSON." : err.message);
    }
  }

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.applyDataFixes(patch));
      setPatch(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = patch ? describeFixes(patch) : null;
  const leftAlone = result
    ? joinCounts([
        [result.years.alreadyCorrect, 'year already correct', 'years already correct'],
        [result.years.editedSince, "year you'd changed", "years you'd changed"],
        [result.descriptions.alreadyHad, 'book that already had a description', 'books that already had a description'],
        [result.series.alreadyHad, 'book that already had a series', 'books that already had a series'],
        [result.isbns.alreadyHad, 'book that already had an ISBN', 'books that already had an ISBN'],
        [result.isbns.usedByAnother, 'ISBN another book already has', 'ISBNs other books already have'],
      ])
    : '';
  const notFound = result
    ? result.years.notFound + result.descriptions.notFound + result.series.notFound + result.isbns.notFound
    : 0;

  return (
    <div className="modal-overlay" onClick={busy ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Apply data fixes</h2>
        <p className="empty-hint" style={{ marginTop: 0 }}>
          Merges corrected first-published years, descriptions and series from a fixes file into your library. Nothing is
          replaced: a year is only changed if it still has the old value (or is blank), and a description or series is only
          added to books that have none — anything you've edited yourself is left alone.
        </p>

        <input ref={inputRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={onFile} />

        {!patch && !result && (
          <button className="btn btn-secondary" onClick={() => inputRef.current?.click()}>
            Choose fixes file…
          </button>
        )}

        {counts && (
          <p>
            <strong>{fileName}</strong>
            <br />
            {joinCounts([
              [counts.years, 'year'],
              [counts.descriptions, 'description'],
              [counts.series, 'series', 'series'],
              [counts.isbns, 'ISBN'],
            ])}{' '}
            to check.
          </p>
        )}

        {result && (
          <div>
            <p style={{ marginBottom: 6 }}>
              <strong>Done.</strong> Updated{' '}
              {joinCounts([
                [result.years.applied, 'year'],
                [result.descriptions.applied, 'description'],
                [result.series.applied, 'series', 'series'],
                [result.isbns.applied, 'ISBN'],
              ]) || 'nothing'}
              .
            </p>
            <p className="empty-hint" style={{ marginTop: 0 }}>
              {leftAlone && `Left as they were: ${leftAlone}. `}
              {notFound > 0 && `Couldn't find a matching book for ${notFound} entries (renamed or removed books).`}
            </p>
          </div>
        )}

        {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            {result ? 'Close' : 'Cancel'}
          </button>
          {patch && (
            <button className="btn" onClick={apply} disabled={busy}>
              {busy ? 'Applying…' : 'Apply'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
