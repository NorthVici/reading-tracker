// Stand-in for a book with no cover art: a muted, book-shaped tile whose colour
// is derived from the title (so a given book is always the same colour, and
// neighbouring rows differ), with a spine edge and the title's first letter.
// Larger sizes also print the title and author like a plain paperback cover.
// The wrapping element's width/height come from whatever class the caller
// passes in; `size` only decides how much text fits.

import { PALETTE, hash, initial } from '../coverPalette.js';

export default function CoverPlaceholder({ title, author, size = 'sm', className = '', style }) {
  const [h, s, l] = PALETTE[hash(title || '') % PALETTE.length];
  const showText = size === 'md' || size === 'lg';
  return (
    <div
      className={`cover-ph cover-ph-${size} ${className}`.trim()}
      style={{
        ...style,
        background: `linear-gradient(160deg, hsl(${h} ${s}% ${l + 6}%), hsl(${h} ${s}% ${l - 6}%))`,
      }}
      aria-hidden="true"
    >
      <span className="cover-ph-letter">{initial(title)}</span>
      {showText && (
        <>
          <span className="cover-ph-title">{title}</span>
          {size === 'lg' && author && <span className="cover-ph-author">{author.split(';')[0]}</span>}
        </>
      )}
    </div>
  );
}
