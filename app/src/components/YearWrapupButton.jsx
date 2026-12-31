import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { api } from '../api.js';
import { drawYearWrapup, canvasToFile } from '../wrapupImage.js';
import { yearHighlights } from '../yearHighlights.js';
import ShareImageModal from './ShareImageModal.jsx';

async function makeYearFile(year) {
  const [stats, goals, read] = await Promise.all([
    api.getStats(year),
    api.getGoals(year).catch(() => []),
    api.getBooks({ status: 'read' }),
  ]);
  const books = read
    .filter((b) => b.finish_date?.startsWith(String(year)))
    .sort((a, b) => (a.finish_date < b.finish_date ? -1 : 1));
  const canvas = await drawYearWrapup({
    year,
    total: stats.totalBooksReadThisYear,
    pages: stats.totalPagesReadThisYear || 0,
    goal: goals.find((g) => g.type === 'total_books') || null,
    books,
    highlights: yearHighlights(books),
  });
  return canvasToFile(canvas, `reading-wrap-up-${year}.png`);
}

// "Share <year> wrap-up" at the top of Stats' year view.
export default function YearWrapupButton({ year }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary year-share" onClick={() => setOpen(true)}>
        <Share2 size={18} />
        Share {year} wrap-up
      </button>
      {open && (
        <ShareImageModal
          title={`${year} wrap-up`}
          alt={`Your ${year} reading wrap-up`}
          makeFile={() => makeYearFile(year)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
