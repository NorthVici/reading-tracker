// What a one-tap Start reading changes (BookDetail, Home "Up next").
// Resuming a PAUSED book keeps the day it was first started and the page it
// was left on. A To Read book starts on `today` at page 0: it can carry a
// leftover start date or page (2026-12-06: The Labyrinth of the Spirits kept
// 15/10 and page 805 from the move to the phone, showing "Day 52" on its first
// day), and neither may be reused.
export function startReadingPatch(book, today) {
  if (book.status === 'paused') {
    return { status: 'reading', start_date: book.start_date || today };
  }
  return { status: 'reading', start_date: today, current_page: 0 };
}
