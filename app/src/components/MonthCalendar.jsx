import { useEffect, useMemo, useState } from 'react';
import { useReturningState } from '../useScrollRestore.js';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react';
import { api } from '../api.js';
import BookCover from './BookCover.jsx';
import WrapupModal from './WrapupModal.jsx';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// A month-at-a-glance calendar for the selected Stats year: each day a book
// was finished shows that book's cover (with its star rating), every other
// day is a plain numbered cell. The three headline numbers come from the
// year-scoped `stats.monthly` array the Stats page already has, so this only
// fetches the finished-books list for the covers. Remounted per year (see
// the `key` where it's rendered in Stats.jsx) so month state resets cleanly
// when the year dropdown changes.
export default function MonthCalendar({ year, monthly }) {
  const navigate = useNavigate();
  const now = new Date();
  const isCurrentYear = year === now.getFullYear();

  // Open on the latest month (up to today, for the current year) that has any
  // reading in it, so the first view isn't an empty grey grid; if the whole
  // year is empty, fall back to the current month / December.
  const [month, setMonth] = useReturningState(`calendar-month-${year}`, () => {
    const last = isCurrentYear ? now.getMonth() : 11;
    for (let i = last; i >= 0; i--) if (monthly[i]?.books > 0 || monthly[i]?.pages > 0) return i;
    return last;
  });
  const [readBooks, setReadBooks] = useState([]);
  const [wrapupOpen, setWrapupOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Current finished reads plus earlier reads of books being re-read.
    Promise.all([api.getBooks({ status: 'read' }), api.listPastReads()])
      .then(([books, pastReads]) => {
        if (!cancelled) setReadBooks([...books, ...pastReads]);
      })
      .catch(() => {
        // Covers are decoration — the numbers above still render without them.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const finishedByDay = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const byDay = new Map();
    for (const b of readBooks) {
      if (!b.finish_date || !b.finish_date.startsWith(prefix)) continue;
      const day = Number(b.finish_date.slice(8, 10));
      byDay.set(day, [...(byDay.get(day) || []), b]);
    }
    return byDay;
  }, [readBooks, year, month]);

  // The month's finished reads in finish order, for the wrap-up image. Past
  // reads (from read_history) carry no genres, so borrow them from the book's
  // current row.
  const monthBooks = useMemo(() => {
    const genresById = new Map(readBooks.filter((b) => b.genres).map((b) => [b.id, b.genres]));
    return [...finishedByDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .flatMap(([, list]) => list)
      .map((b) => (b.genres ? b : { ...b, genres: genresById.get(b.id) || [] }));
  }, [finishedByDay, readBooks]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Monday-first: JS getDay() is Sunday=0, so shift it.
  const leadingBlanks = (new Date(year, month, 1).getDay() + 6) % 7;
  const isCurrentMonth = isCurrentYear && month === now.getMonth();

  const monthStats = monthly[month] || { books: 0, pages: 0, pace: 0 };
  // Pages/day is the books' own reading pace (their pages ÷ the days each took,
  // start to finish), the same figure as the "pages/reading day" charts. It used
  // to be the month's pages ÷ days elapsed, but a book's pages all land in the
  // month it was finished, so a book finished on the 1st showed its whole length
  // as one day's reading (user report 2026-11-01: 416 pages, 416 pages/day).
  // Books with no start date have no pace; a month of only those falls back to
  // pages ÷ days (days so far for the current month).
  const divisor = isCurrentMonth ? now.getDate() : daysInMonth;
  const pagesPerDay = monthStats.pace
    ? Math.round(monthStats.pace)
    : monthStats.pages
      ? Math.round(monthStats.pages / divisor)
      : 0;

  const cells = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(<div key={`blank-${i}`} />);
  for (let day = 1; day <= daysInMonth; day++) {
    const finished = finishedByDay.get(day);
    if (finished) {
      const top = finished[0];
      cells.push(
        <button
          key={day}
          type="button"
          className="month-cal-day month-cal-book"
          onClick={() => navigate(`/books/${top.id}`, { state: { from: '/stats' } })}
          aria-label={`${top.title}, finished on the ${day}${finished.length > 1 ? ` (+${finished.length - 1} more)` : ''}`}
        >
          <BookCover src={top.cover_url} title={top.title} size="xs" className="month-cal-cover" />
          {finished.length > 1 && <span className="month-cal-more">+{finished.length - 1}</span>}
          {top.rating ? <span className="month-cal-rating">★ {top.rating}</span> : null}
        </button>
      );
    } else {
      const isToday = isCurrentMonth && day === now.getDate();
      cells.push(
        <div key={day} className={`month-cal-day month-cal-empty${isToday ? ' month-cal-today' : ''}`}>
          {day}
        </div>
      );
    }
  }

  return (
    <div className="month-cal">
      <div className="month-cal-header">
        <button
          type="button"
          className="month-cal-nav"
          onClick={() => setMonth((m) => m - 1)}
          disabled={month === 0}
          aria-label="Previous month"
        >
          <ChevronLeft size={20} strokeWidth={2.5} />
        </button>
        <div className="month-cal-title">
          <div className="month-cal-month">{MONTH_NAMES[month]}</div>
          <div className="month-cal-year">{year}</div>
        </div>
        <button
          type="button"
          className="month-cal-nav"
          onClick={() => setMonth((m) => m + 1)}
          disabled={month === 11}
          aria-label="Next month"
        >
          <ChevronRight size={20} strokeWidth={2.5} />
        </button>
      </div>

      <div className="stat-row">
        <div>
          <div className="stat-row-value">{monthStats.books}</div>
          <div className="stat-row-label">Books</div>
        </div>
        <div>
          <div className="stat-row-value">{monthStats.pages.toLocaleString()}</div>
          <div className="stat-row-label">Pages</div>
        </div>
        <div>
          <div className="stat-row-value">{pagesPerDay}</div>
          <div className="stat-row-label">Pages/day</div>
        </div>
      </div>

      <div className="month-cal-grid">
        {WEEKDAYS.map((d) => (
          <div key={d} className="month-cal-weekday">
            {d}
          </div>
        ))}
        {cells}
      </div>

      {monthStats.books > 0 && (
        <button type="button" className="btn btn-secondary month-cal-share" onClick={() => setWrapupOpen(true)}>
          <Share2 size={18} />
          Share {MONTH_NAMES[month]} wrap-up
        </button>
      )}

      {wrapupOpen && (
        <WrapupModal
          year={year}
          month={month}
          monthName={MONTH_NAMES[month]}
          monthStats={monthStats}
          pagesPerDay={pagesPerDay}
          yearBooks={monthly.reduce((sum, m) => sum + (m?.books || 0), 0)}
          books={monthBooks}
          onClose={() => setWrapupOpen(false)}
        />
      )}
    </div>
  );
}
