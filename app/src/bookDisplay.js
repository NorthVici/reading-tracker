import { Bookmark, BookOpen, CheckCircle2, Heart, Pause, XCircle } from 'lucide-react';
import { formatDate } from './dates.js';

export const STATUS_LABEL = {
  wishlist: 'Wishlist',
  to_read: 'To Read',
  reading: 'Reading',
  paused: 'Paused',
  read: 'Read',
  dnf: 'Did Not Finish',
};

// The icon shown at the right edge of a book row for its status.
export const STATUS_ICON = {
  wishlist: Heart,
  to_read: Bookmark,
  reading: BookOpen,
  paused: Pause,
  read: CheckCircle2,
  dnf: XCircle,
};

// One-line "when" for a book row: the start–finish range if both are known,
// "Started …"/"Finished …" if only one is, otherwise just its status.
export function dateLine(book, { fallbackToStatus = true } = {}) {
  if (book.start_date && book.finish_date) return `${formatDate(book.start_date)} – ${formatDate(book.finish_date)}`;
  if (book.finish_date) return `Finished ${formatDate(book.finish_date)}`;
  if (book.start_date) return `Started ${formatDate(book.start_date)}`;
  return fallbackToStatus ? STATUS_LABEL[book.status] || book.status : null;
}
