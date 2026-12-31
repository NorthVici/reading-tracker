import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

// Deleting a reading-log entry undoes that session. If the book is still exactly
// where the entry left it (current_page === the entry's current_page_after), the
// page is rolled back to where it was before the session. That's what makes an
// accidental "Finished" (which logs the remaining pages in one entry) fully
// reversible: removing that entry puts the book back on its old page, and if it
// had been marked read only because of that entry it goes back to "reading" with
// no finish date. If the book has since moved on (or the entry has no recorded
// page), only the log row is removed and current_page is left alone — the
// exact-page field / Edit form are the fix-up path then. (Before 2026-10-16 this
// never touched current_page, so an accidental Finished left the book stuck at
// 100%.)
export async function deleteLogEntry(id) {
  const db = await ensureLocalDb();
  const entry = db.prepare('SELECT * FROM reading_log WHERE id = ?').get(id);
  if (!entry) throw new LocalApiError(404, 'Reading log entry not found');

  db.prepare('DELETE FROM reading_log WHERE id = ?').run(id);

  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(entry.book_id);
  if (book && entry.current_page_after != null && book.current_page === entry.current_page_after) {
    const newPage = Math.max(0, entry.current_page_after - entry.pages_read);
    let status = book.status;
    let finishDate = book.finish_date;
    if (status === 'read' && book.total_pages && newPage < book.total_pages) {
      status = 'reading';
    }
    // A finish date only makes sense on a finished/abandoned book — clear a stale
    // one (e.g. left behind after changing the status back by hand).
    if (status !== 'read' && status !== 'dnf') finishDate = null;
    db.prepare('UPDATE books SET current_page = ?, status = ?, finish_date = ? WHERE id = ?').run(
      newPage,
      status,
      finishDate,
      book.id
    );
  }
  return null;
}
