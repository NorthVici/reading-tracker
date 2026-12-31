import { api } from '../api.js';
import { drawWrapup, canvasToFile } from '../wrapupImage.js';
import ShareImageModal from './ShareImageModal.jsx';

// The end-of-month wrap-up image (Stats → month calendar → "Share … wrap-up").
export default function WrapupModal({ year, month, monthName, monthStats, pagesPerDay, yearBooks, books, onClose }) {
  async function makeFile() {
    const goals = await api.getGoals(year).catch(() => []);
    const goal = goals.find((g) => g.type === 'total_books');
    const rated = books.filter((b) => b.rating);
    const avg = rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null;
    const genreCounts = new Map();
    for (const b of books) for (const g of b.genres || []) genreCounts.set(g.name, (genreCounts.get(g.name) || 0) + 1);
    const topGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
    const canvas = await drawWrapup({
      monthName,
      year,
      books: monthStats.books,
      pages: monthStats.pages,
      covers: books,
      stats: [
        [pagesPerDay, 'pages/day'],
        [avg ? `${avg.toFixed(1)}★` : '–', 'avg rating'],
        [topGenre || '–', 'top genre'],
        goal ? [`${goal.count}/${goal.target}`, `${year} goal`] : [String(yearBooks), `books in ${year}`],
      ],
    });
    return canvasToFile(canvas, `reading-wrap-up-${year}-${String(month + 1).padStart(2, '0')}.png`);
  }

  return (
    <ShareImageModal
      title={`${monthName} wrap-up`}
      alt={`Your ${monthName} ${year} reading wrap-up`}
      makeFile={makeFile}
      onClose={onClose}
    />
  );
}
