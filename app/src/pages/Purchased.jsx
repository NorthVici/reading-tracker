import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { getCurrencySymbol } from '../currency.js';
import { formatDate } from '../dates.js';
import BookCard from '../components/BookCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useRestoreScroll, useReturningState } from '../useScrollRestore.js';

function StatCard({ value, label }) {
  return (
    <div className="stat-card">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}

export default function Purchased() {
  const [books, setBooks] = useState([]);
  const [stats, setStats] = useState(null);
  const [year, setYear] = useReturningState('purchased-year', 'all');
  const [loading, setLoading] = useState(true);
  useRestoreScroll(!loading);
  const [error, setError] = useState(null);
  const currencySymbol = getCurrencySymbol();

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [b, s] = await Promise.all([api.getBooks({ owned: true }), api.getStats()]);
        setBooks(b);
        setStats(s);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="loading">Loading your purchases…</div>;
  if (error) return <div className="error-box">{error}</div>;
  if (!stats) return null;

  const visibleBooks = books
    .map((book) => ({
      ...book,
      purchases: year === 'all' ? book.purchases : book.purchases.filter((p) => p.date.startsWith(year)),
    }))
    .filter((book) => book.purchases.length > 0);

  // Every figure below is computed from the same list that's shown, so the cards
  // always agree with the rows under them and with the selected year. (They used to
  // read all-time totals from getStats(), so picking a year changed the list but
  // not "Books purchased" — 71 whichever year you chose.)
  const spent = visibleBooks.reduce((sum, b) => sum + b.purchases.reduce((s, p) => s + p.price, 0), 0);

  return (
    <div>
      <PageHeader title="Purchased Books" subtitle="What you've spent building your library." back={{ to: '/', label: 'Home' }}>
          <select className="select" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="all">All years</option>
            {stats.availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
      </PageHeader>

      <div className="stats-grid">
        <StatCard
          value={`${currencySymbol}${spent.toFixed(2)}`}
          label={year === 'all' ? 'Total spent (all time)' : `Spent in ${year}`}
        />
        <StatCard
          value={visibleBooks.length ? `${currencySymbol}${(spent / visibleBooks.length).toFixed(2)}` : '—'}
          label="Average per book"
        />
        <StatCard value={visibleBooks.length} label={year === 'all' ? 'Books purchased' : `Books purchased in ${year}`} />
      </div>

      {visibleBooks.length === 0 ? (
        <div className="empty-hint">No purchases {year !== 'all' ? `in ${year}` : 'logged'} yet.</div>
      ) : (
        <div className="column" style={{ maxWidth: 520 }}>
          {visibleBooks.map((book) => (
            <div key={book.id} style={{ marginBottom: 18 }}>
              <BookCard book={book} />
              <ul className="log-list">
                {book.purchases.map((p) => (
                  <li key={p.id}>
                    <span>
                      {formatDate(p.date)}
                      {p.source ? ` · ${p.source}` : ''}
                    </span>
                    <span>{currencySymbol}{p.price.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
