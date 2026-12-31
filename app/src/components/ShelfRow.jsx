import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

// One row of the Shelves hub / Series list / Settings data actions: a rounded
// tile (an icon, or a book cover when `cover` is given), bold label, muted
// subtitle, and an arrow.
export default function ShelfRow({ label, subtitle, icon: Icon, cover, onClick, disabled = false }) {
  const [coverFailed, setCoverFailed] = useState(false);
  useEffect(() => setCoverFailed(false), [cover]);
  return (
    <button type="button" className="shelf-row" onClick={onClick} disabled={disabled}>
      <span className="shelf-row-icon">
        {cover && !coverFailed ? (
          <img src={cover} alt="" className="shelf-row-cover" onError={() => setCoverFailed(true)} />
        ) : (
          Icon && <Icon size={24} strokeWidth={2} />
        )}
      </span>
      <span className="shelf-row-text">
        <span className="shelf-row-title">{label}</span>
        <span className="shelf-row-count">{subtitle}</span>
      </span>
      <ArrowRight size={20} strokeWidth={2} className="shelf-row-arrow" />
    </button>
  );
}
