import { useEffect, useState } from 'react';
import CoverPlaceholder from './CoverPlaceholder.jsx';
import { looksLikeCover } from '../coverCheck.js';

// A book cover that never shows a blank box: with no cover URL, or when the image
// fails to load (a dead link, a removed Open Library cover, being offline on first
// view), it falls back to the same title-coloured placeholder used for coverless
// books. `className` styles the <img>; `placeholderClassName` (default: the same)
// styles the placeholder, for places where the two need different classes.
// A picture that loads but isn't a real cover (a "no image available" sticker,
// Google's grey placeholder — see coverCheck.js) also shows the placeholder.
export default function BookCover({
  src,
  title,
  author,
  size = 'sm',
  className = '',
  placeholderClassName,
  style,
  lazy = false,
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    return <CoverPlaceholder title={title} author={author} size={size} className={placeholderClassName ?? className} style={style} />;
  }
  return (
    <img
      src={src}
      alt=""
      className={className || undefined}
      style={style}
      loading={lazy ? 'lazy' : undefined}
      decoding={lazy ? 'async' : undefined}
      onError={() => setFailed(true)}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (!looksLikeCover(img.naturalWidth, img.naturalHeight, src)) setFailed(true);
      }}
    />
  );
}
