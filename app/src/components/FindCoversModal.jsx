import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { lookupReachable, lookupStats } from '../bookSources.js';
import { checkSavedCover, findCover } from '../coverSources.js';
import { forgetCheckedCover, isCoverChecked, rememberCheckedCovers } from '../checkedCovers.js';
import { getGoogleKey } from '../googleBooksKey.js';

// Looks up covers for every book that has none (cover_url empty). Runs on the
// phone against the live library, one book at a time with a progress bar, and
// saves each cover as soon as it's found — so stopping part-way keeps what was
// already found. Before that it checks every saved cover (not your photos) and
// adds any that are a "no image" picture rather than a cover (coverCheck.js) —
// those get a real cover if one is found, otherwise their picture is cleared.
export default function FindCoversModal({ onClose, onDone }) {
  const [missing, setMissing] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | checking | running | done
  const [unchecked, setUnchecked] = useState(0);
  const [checked, setChecked] = useState(0);
  const [found, setFound] = useState([]);
  const [current, setCurrent] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const abortRef = useRef(null);
  const startedRef = useRef(false);

  const [allBooks, setAllBooks] = useState([]);
  const [scan, setScan] = useState(null); // { done, total } while checking saved covers
  const [badCount, setBadCount] = useState(0); // saved covers that were "no image" pictures
  const [cleared, setCleared] = useState(0);

  useEffect(() => {
    api
      .getBooks({})
      .then((books) => {
        setAllBooks(books);
        setMissing(books.filter((b) => !b.cover_url));
      })
      .catch((err) => setError(err.message));
    return () => abortRef.current?.abort(); // closing the modal stops a run
  }, []);

  // Every saved cover that's a web image (photos are skipped), 8 at a time.
  // Covers already found to be real on an earlier run are remembered on this
  // phone (checkedCovers.js), so only new or changed covers are looked at.
  async function findBadSavedCovers(signal) {
    const toCheck = allBooks.filter((b) => /^https?:/.test(b.cover_url || '') && !isCoverChecked(b.cover_url));
    const bad = [];
    if (!toCheck.length) return bad;
    setScan({ done: 0, total: toCheck.length });
    for (let i = 0; i < toCheck.length; i += 8) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      const batch = toCheck.slice(i, i + 8);
      const checks = await Promise.all(batch.map((b) => checkSavedCover(b.cover_url)));
      const ok = [];
      batch.forEach((b, j) => {
        if (checks[j] === 'bad') bad.push({ ...b, hasPlaceholder: true });
        if (checks[j] === 'ok') ok.push(b.cover_url);
      });
      rememberCheckedCovers(ok);
      setScan({ done: Math.min(i + 8, toCheck.length), total: toCheck.length });
    }
    setScan(null);
    return bad;
  }

  async function start() {
    // The reachability check can take several seconds when Open Library is busy:
    // show that straight away and ignore further taps (each used to start a run).
    // (A ref, not `phase`: taps in quick succession all see the old state.)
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
    setChecked(0);
    setFound([]);
    setUnchecked(0);
    setCleared(0);
    const hits = [];
    let skipped = 0;
    let clearedCount = 0;
    try {
      const bad = await findBadSavedCovers(controller.signal);
      setBadCount(bad.length);
      const list = [...bad, ...missing];
      setMissing(list);
      for (let i = 0; i < list.length; i++) {
        const book = list[i];
        setCurrent(book.title);
        const failuresBefore = lookupStats.failedRequests;
        const result = await findCover(book, controller.signal);
        if (!result && lookupStats.failedRequests > failuresBefore) {
          skipped += 1; // a lookup failed, so "no cover" isn't certain
          setUnchecked(skipped);
        }
        if (!result && book.hasPlaceholder) {
          // No real cover anywhere: drop the "image not available" picture so the
          // app's own cover placeholder shows instead.
          await api.updateBook(book.id, { cover_url: null });
          forgetCheckedCover(book.cover_url);
          clearedCount += 1;
          setCleared(clearedCount);
        }
        if (result) {
          await api.updateBook(book.id, { cover_url: result.url });
          rememberCheckedCovers([result.url]); // findCover only returns real covers
          hits.push({ title: book.title, source: result.source });
          setFound([...hits]);
        }
        setChecked(i + 1);
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    }
    // Google Books is only a fallback (see coverSources.js); mention it only if it
    // was refused, and without making it sound like something went wrong.
    if (lookupStats.googleError) {
      setNote(`Google Books couldn't be searched: ${lookupStats.googleError}`);
    } else if (lookupStats.googleDown) {
      setNote(
        getGoogleKey()
          ? "Only Open Library could be searched this time — Google Books wasn't available."
          : 'Only Open Library could be searched. Add your own Google Books key in Settings to search Google Books too.'
      );
    }
    setPhase('done');
    setCurrent('');
    onDone?.();
  }

  function stop() {
    abortRef.current?.abort();
  }

  const total = missing?.length ?? 0;
  const pct = scan ? Math.round((scan.done / Math.max(scan.total, 1)) * 100) : total ? Math.round((checked / total) * 100) : 0;
  const stillMissing = total - found.length;
  const hasSavedCovers = allBooks.some((b) => /^https?:/.test(b.cover_url || ''));

  return (
    <div className="modal-overlay" onClick={phase === 'running' ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Find missing covers</h2>

        {missing === null && !error && <p className="empty-hint">Checking your library…</p>}

        {phase === 'idle' && missing !== null && (
          <>
            <p style={{ marginTop: 0 }}>
              {total === 0
                ? 'Every book has a cover.'
                : `${total} ${total === 1 ? 'book has' : 'books have'} no cover.`}
            </p>
            {(total > 0 || hasSavedCovers) && (
              <p className="empty-hint">
                This first checks any covers it hasn't checked before for "no image" pictures, then looks up a cover for each book
                without a real one in Open Library and Google Books, matching on the ISBN or an exact title and author. It
                needs an internet connection and can take a few minutes — keep the app open. Real covers and your own photos
                are never changed.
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
              {scan
                ? `Checking your existing covers — ${scan.done} of ${scan.total}`
                : `Checked ${checked} of ${total} · found ${found.length}${phase === 'running' && current ? ` — ${current}` : ''}`}
            </p>
          </>
        )}

        {phase === 'done' && (
          <>
            <p>
              {found.length > 0
                ? `Added ${found.length} ${found.length === 1 ? 'cover' : 'covers'}.`
                : 'No new covers found.'}
              {badCount > 0 &&
                ` ${badCount} of your covers ${badCount === 1 ? 'was a "no image" picture' : 'were "no image" pictures'}${
                  cleared > 0 ? ` — ${cleared} with no real cover available ${cleared === 1 ? 'was' : 'were'} cleared` : ''
                }.`}
              {stillMissing > 0 &&
                ` ${stillMissing} ${stillMissing === 1 ? 'book still has' : 'books still have'} none — for those, open the book, tap … → Edit details → More details → Take photo.`}
            </p>
            {unchecked > 0 && (
              <p className="empty-hint">
                Open Library didn't answer for {unchecked} {unchecked === 1 ? 'book' : 'books'}, so{' '}
                {unchecked === 1 ? 'it' : 'they'} may still have a cover there — run this again later to retry.
              </p>
            )}
            {note && <p className="empty-hint">{note}</p>}
          </>
        )}

        {error && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{error}</p>}

        <div className="modal-actions">
          {phase === 'running' ? (
            <button className="btn btn-secondary" onClick={stop}>
              Stop
            </button>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
              {(phase === 'idle' || phase === 'checking') && (total > 0 || hasSavedCovers) && (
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
