import { useEffect, useState } from 'react';
import { Share2 } from 'lucide-react';

// Preview + share for a wrap-up image. `makeFile` (async, returns a File) runs as
// soon as this opens, so the Share button can hand a ready file to the phone's
// share sheet straight from the tap — iOS only allows navigator.share() directly
// in response to a tap, not after awaiting a slow drawing step. Without Web Share
// (a desktop browser), the button downloads the PNG instead.
export default function ShareImageModal({ title, alt, makeFile, onClose }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let url = null;
    makeFile()
      .then((made) => {
        if (cancelled) return;
        url = URL.createObjectURL(made);
        setFile(made);
        setPreviewUrl(url);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "The image couldn't be made");
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // Drawn once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canShare = file && navigator.canShare && navigator.canShare({ files: [file] });

  async function handleShare() {
    if (!file) return;
    if (canShare) {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message);
      }
      return;
    }
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = file.name;
    a.click();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal wrapup-modal" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="wrapup-preview">
          {previewUrl ? (
            <img src={previewUrl} alt={alt} />
          ) : (
            !error && <div className="wrapup-loading">Making your wrap-up…</div>
          )}
        </div>
        {error && <p className="panel-form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn" onClick={handleShare} disabled={!file}>
            <Share2 size={18} />
            {canShare || !file ? 'Share' : 'Save image'}
          </button>
        </div>
      </div>
    </div>
  );
}
