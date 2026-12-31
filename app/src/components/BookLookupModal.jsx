import { useEffect, useRef, useState } from 'react';
import { Camera, Heart, ImageUp } from 'lucide-react';
import { decodeBarcodePhoto, startBarcodeScan } from '../barcodeScan.js';
import { api } from '../api.js';
import BookCover from './BookCover.jsx';

// ISBN-10 (9 digits + check digit, which may be X) or ISBN-13 (13 digits),
// ignoring hyphens/spaces the user or a barcode scan might include. Routed
// to the exact single-edition ISBN lookup instead of the fuzzy title/author
// search, which can return multiple ambiguous docs for the same ISBN.
function isIsbnLike(value) {
  const cleaned = value.replace(/[-\s]/g, '');
  return /^\d{9}[\dXx]$/.test(cleaned) || /^\d{13}$/.test(cleaned);
}

const STATUS_LABEL = {
  wishlist: 'Wishlist',
  to_read: 'To Read',
  reading: 'Reading',
  paused: 'Paused',
  read: 'Read',
  dnf: 'Did Not Finish',
};

export default function BookLookupModal({ onClose, onPick, onQuickAdded }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [libraryMatch, setLibraryMatch] = useState(null);
  const [quickAddingIndex, setQuickAddingIndex] = useState(null);
  const [quickAddError, setQuickAddError] = useState(null);
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const photoInputRef = useRef(null);
  const [readingPhoto, setReadingPhoto] = useState(false);

  async function runSearch(q) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setLibraryMatch(null);
    try {
      const data = isIsbnLike(trimmed)
        ? await api.lookupByIsbn(trimmed.replace(/[-\s]/g, ''))
        : await api.lookupBooks(trimmed);
      setResults(data.results);
      if (data.results.length === 0) {
        setError('No matches found. Try a different search, or add manually.');
      } else {
        // Non-blocking — the search results are the important thing; this
        // is a "heads up" surfaced as soon as it resolves, most useful
        // right after a barcode scan where the ISBN is exact.
        const top = data.results[0];
        api
          .checkDuplicateBook({ isbn: top.isbn, title: top.title, author: top.author })
          .then(({ match }) => setLibraryMatch(match))
          .catch(() => {});
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runSearch(query);
  }

  // Skips BookFormModal entirely — for "I just want this on my wishlist",
  // going through the full add-book form is more friction than the action
  // needs. Creates directly from the lookup result's fields, same as what
  // would otherwise get passed into the form as prefill.
  async function handleQuickWishlist(result, index) {
    setQuickAddingIndex(index);
    setQuickAddError(null);
    try {
      let description = result.description ?? null;
      if (!description && result.key) {
        try {
          ({ description } = await api.lookupDescription(result.key));
        } catch {
          // best effort — the book still gets added without one
        }
      }
      await api.createBook({ ...result, description, status: 'wishlist' });
      onQuickAdded();
    } catch (err) {
      setQuickAddError(err.message);
    } finally {
      setQuickAddingIndex(null);
    }
  }

  function searchScannedCode(text) {
    const code = text.replace(/[^0-9Xx]/g, '');
    setQuery(code);
    runSearch(code);
  }

  useEffect(() => {
    if (!scanning) return undefined;
    let cancelled = false;
    startBarcodeScan(videoRef.current, (text) => {
      if (cancelled) return;
      setScanning(false);
      searchScannedCode(text);
    })
      .then((controls) => {
        if (cancelled) controls.stop(); // closed before the camera finished opening
        else controlsRef.current = controls;
      })
      .catch((err) => {
        if (cancelled) return;
        setScanError(
          err?.name === 'NotAllowedError'
            ? 'The app isn\'t allowed to use the camera. Allow it in your phone\'s settings, or use "Photo of barcode" instead.'
            : `The camera couldn't be started${err?.message ? ` (${err.message})` : ''}. Try "Photo of barcode" instead.`
        );
        setScanning(false);
      });
    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  async function handlePhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    setReadingPhoto(true);
    try {
      const text = await decodeBarcodePhoto(file);
      if (text) searchScannedCode(text);
      else setScanError("Couldn't find a barcode in that photo. Try again closer, with the barcode flat and in focus, or type the ISBN printed above it.");
    } catch (err) {
      setScanError(err.message);
    } finally {
      setReadingPhoto(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Find a Book</h2>

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="Title, author, or ISBN…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1 }}
            autoFocus
          />
          <button className="btn" type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!scanning ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setScanError(null);
                setScanning(true);
              }}
            >
              <Camera size={15} strokeWidth={2} />
              Scan barcode
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setScanning(false)}>
              Stop scanning
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={readingPhoto}
            onClick={() => {
              setScanning(false);
              photoInputRef.current?.click();
            }}
          >
            <ImageUp size={15} strokeWidth={2} />
            {readingPhoto ? 'Reading photo…' : 'Photo of barcode'}
          </button>
          <input ref={photoInputRef} type="file" accept="image/*" capture="environment" hidden onChange={handlePhoto} />
        </div>

        {scanning && (
          <div className="scan-view">
            <div className="scan-frame">
              <video ref={videoRef} muted playsInline autoPlay />
              <div className="scan-guide" aria-hidden="true" />
            </div>
            <p className="empty-hint">
              Line the barcode up inside the box, about a hand's width (15–20 cm) away so it's sharp.
            </p>
          </div>
        )}
        {scanError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{scanError}</p>}

        {error && (
          <p style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: 10 }}>{error}</p>
        )}

        {libraryMatch && (
          <div
            style={{
              background: 'var(--accent-soft)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 12,
              marginTop: 10,
              fontSize: '0.85rem',
            }}
          >
            <strong>You already have this book</strong>
            <p style={{ margin: '4px 0 0' }}>
              "{libraryMatch.title}" is already on your {STATUS_LABEL[libraryMatch.status] || libraryMatch.status} shelf.
            </p>
          </div>
        )}

        {results.length > 0 && (
          <div
            style={{
              marginTop: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              maxHeight: 360,
              overflowY: 'auto',
            }}
          >
            {results.map((r, i) => (
              <div key={i} className="book-card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => onPick(r)}
                  style={{
                    display: 'flex',
                    gap: 12,
                    alignItems: 'center',
                    flex: 1,
                    minWidth: 0,
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    textAlign: 'left',
                    font: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <BookCover
                    src={r.cover_url}
                    title={r.title}
                    size="xs"
                    placeholderClassName="lookup-ph"
                    style={r.cover_url ? { width: 40, height: 60, objectFit: 'cover', borderRadius: 4, flexShrink: 0 } : undefined}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h4 style={{ margin: 0 }}>{r.title}</h4>
                    <div className="author">
                      {r.author || 'Unknown author'}
                      {r.publication_year ? ` · ${r.publication_year}` : ''}
                      {r.total_pages ? ` · ${r.total_pages}p` : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleQuickWishlist(r, i)}
                  disabled={quickAddingIndex !== null}
                  style={{ flexShrink: 0 }}
                  title="Add straight to your wishlist"
                >
                  <Heart size={14} strokeWidth={2} />
                  {quickAddingIndex === i ? 'Adding…' : 'Wishlist'}
                </button>
              </div>
            ))}
            {quickAddError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{quickAddError}</p>}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onPick(null)}>
            Skip — add manually
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
