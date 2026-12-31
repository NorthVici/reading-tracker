import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { lookupReachable, lookupStats } from '../bookSources.js';
import { findPageCount } from '../pageCountSources.js';

const books = (n) => `${n} ${n === 1 ? 'book' : 'books'}`;

// Looks up a page count for every book that has none (wishlist books aside), one
// at a time, saving each as it's found so stopping part-way keeps the results.
// Only empty page counts are ever filled in. Works like FindCoversModal.
export default function FindPagesModal({ onClose }) {
  const [missing, setMissing] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | checking | running | done
  const [checked, setChecked] = useState(0);
  const [found, setFound] = useState([]);
  const [current, setCurrent] = useState('');
  const [error, setError] = useState(null);
  const [unanswered, setUnanswered] = useState(0);
  const abortRef = useRef(null);
  const startedRef = useRef(false); // a ref: quick repeat taps all see the old phase

  useEffect(() => {
    api
      .getBooks({})
      .then((all) => setMissing(all.filter((b) => !b.total_pages && b.status !== 'wishlist')))
      .catch((err) => setError(err.message));
    return () => abortRef.current?.abort(); // closing the modal stops a run
  }, []);

  async function start() {
    if (startedRef.current) return;
    startedRef.current = true;
    setError(null);
    setPhase('checking');
    if (!(await lookupReachable())) {
      setPhase('idle');
      startedRef.current = false;
      setError("Couldn't reach Open Library. Check your internet connection, or try again in a little while — it's sometimes busy.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    lookupStats.googleDown = false;
    lookupStats.googleError = null;
    setPhase('running');
    const hits = [];
    let failed = 0;
    try {
      for (const [i, book] of missing.entries()) {
        setCurrent(book.title);
        const failuresBefore = lookupStats.failedRequests;
        const result = await findPageCount(book, controller.signal);
        if (result) {
          await api.updateBook(book.id, { total_pages: result.pages });
          hits.push({ id: book.id, title: book.title, pages: result.pages });
          setFound([...hits]);
        } else if (lookupStats.failedRequests > failuresBefore) {
          failed += 1; // a lookup failed, so "not found" isn't certain
          setUnanswered(failed);
        }
        setChecked(i + 1);
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    }
    setPhase('done');
    setCurrent('');
  }

  const total = missing?.length ?? 0;
  const pct = total ? Math.round((checked / total) * 100) : 0;
  const unmatched = total - found.length;

  return (
    <div className="modal-overlay" onClick={phase === 'running' ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Find missing page counts</h2>

        {missing === null && !error && <p className="empty-hint">Checking your library…</p>}

        {phase === 'idle' && missing !== null && (
          <>
            <p style={{ marginTop: 0 }}>
              {total === 0
                ? 'Every book has a page count.'
                : `${total} ${total === 1 ? 'book has' : 'books have'} no page count.`}
            </p>
            {total > 0 && (
              <p className="empty-hint">
                This looks up each one in Open Library and Google Books, matching on the ISBN or an exact title and author,
                and fills in the page count. Page counts you've entered yourself are never changed. Wishlist books are
                skipped. It needs an internet connection and can take a few minutes, so keep the app open.
              </p>
            )}
          </>
        )}

        {phase === 'checking' && <p className="empty-hint">Connecting to Open Library…</p>}

        {(phase === 'running' || phase === 'done') && (
          <>
            <div className="progress-track" style={{ marginTop: 8 }}>
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <p className="empty-hint" style={{ marginTop: 8 }}>
              {`Checked ${checked} of ${total} · found ${found.length}${phase === 'running' && current ? ` — ${current}` : ''}`}
            </p>
          </>
        )}

        {phase === 'done' && (
          <>
            <p>
              {found.length === 0
                ? 'No page counts found. You can add them from Edit details.'
                : `Added page counts to ${books(found.length)}.${
                    unmatched > 0 ? ` ${unmatched} couldn't be matched — you can add those from Edit details.` : ''
                  }`}
            </p>
            {found.length > 0 && (
              <ul className="found-list">
                {found.map((b) => (
                  <li key={b.id}>
                    <span>{b.title}</span>
                    <span>{b.pages} pages</span>
                  </li>
                ))}
              </ul>
            )}
            {unanswered > 0 && (
              <p className="empty-hint">
                {`Open Library didn't answer for ${books(unanswered)}, so run this again later to retry.`}
              </p>
            )}
          </>
        )}

        {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

        <div className="modal-actions">
          {phase === 'running' ? (
            <button className="btn btn-secondary" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
              {(phase === 'idle' || phase === 'checking') && total > 0 && (
                <button className="btn" onClick={start} disabled={phase === 'checking'}>
                  {phase === 'checking' ? 'Connecting…' : 'Start'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
