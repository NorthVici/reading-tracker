import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Target, CheckCircle2 } from 'lucide-react';
import { api } from '../api.js';
import { getCurrencySymbol } from '../currency.js';
import GoalsModal from '../components/GoalsModal.jsx';
import MonthCalendar from '../components/MonthCalendar.jsx';
import MissingDataNotes from '../components/MissingDataNotes.jsx';
import YearWrapupButton from '../components/YearWrapupButton.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { rememberScroll, useRestoreScroll, useReturningState } from '../useScrollRestore.js';

// Validated palette (see dataviz skill / references/palette.md), one set per
// theme. The dark categorical steps are the reference palette's dark column,
// re-validated against this app's dark background (#1b1a17): all checks pass.
// The accent colour picker only changes --accent, never this palette.
const COLORS = {
  light: {
    surface: '#fcfcfb',
    primaryInk: '#0b0b0b',
    secondaryInk: '#52514e',
    mutedInk: '#898781',
    grid: '#e1e0d9',
    seqBlue: '#2a78d6',
    seqOrange: '#eb6834',
    seqAqua: '#1baf7a',
    categorical: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300'],
  },
  dark: {
    surface: '#26241f',
    primaryInk: '#ece7dc',
    secondaryInk: '#c3bdb0',
    mutedInk: '#9a9387',
    grid: '#34312a',
    seqBlue: '#3987e5',
    seqOrange: '#d95926',
    seqAqua: '#199e70',
    categorical: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300'],
  },
};

// Single-series bars (books, pages, pace, spend, authors, ratings…) take the
// user's accent colour so Stats matches the rest of the app; the categorical
// palette (the stacked genre chart) stays fixed, since it needs distinct hues
// no matter which accent is picked. Read from the live --accent at render, so
// it follows the Settings picker.
// Re-renders when the theme changes while Stats is open ("Match phone" can flip
// it at any moment); theme.js fires 'themechange' on <window>.
function useChartColors() {
  const [, setThemeTick] = useState(0);
  useEffect(() => {
    const onChange = () => setThemeTick((n) => n + 1);
    window.addEventListener('themechange', onChange);
    return () => window.removeEventListener('themechange', onChange);
  }, []);
  const base = document.documentElement.getAttribute('data-theme') === 'dark' ? COLORS.dark : COLORS.light;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  return {
    ...base,
    seqBlue: accent || base.seqBlue,
    seqOrange: accent || base.seqOrange,
    seqAqua: accent || base.seqAqua,
  };
}

// "1 book", not "1 books" (pages/reading day stays as it is).
const SINGULAR = { books: 'book', days: 'day', pages: 'page' };

function ChartTooltip({ active, payload, label, suffix, prefix, c }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: c.surface,
        border: `1px solid ${c.grid}`,
        borderRadius: 8,
        padding: '8px 12px',
        fontSize: '0.82rem',
        color: c.primaryInk,
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      }}
    >
      <div style={{ color: c.secondaryInk, marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700 }}>
        {prefix}
        {payload[0].value} {payload[0].value === 1 && SINGULAR[suffix] ? SINGULAR[suffix] : suffix}
      </div>
    </div>
  );
}

function StackedTooltip({ active, payload, label, c }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: c.surface,
        border: `1px solid ${c.grid}`,
        borderRadius: 8,
        padding: '8px 12px',
        fontSize: '0.82rem',
        color: c.primaryInk,
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      }}
    >
      <div style={{ color: c.secondaryInk, marginBottom: 4 }}>{label}</div>
      {payload
        .filter((p) => p.value)
        .map((p) => (
          <div key={p.dataKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: p.color }}>{p.dataKey}</span>
            <span style={{ fontWeight: 700 }}>{p.value}</span>
          </div>
        ))}
    </div>
  );
}

function StatCard({ value, label }) {
  return (
    <div className="stat-card">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}

// Invisible full-size target behind a tappable bar (see openGroup in Stats).
const TAP_TARGET = { fill: 'transparent', cursor: 'pointer' };

export default function Stats() {
  const [stats, setStats] = useState(null);
  const [goals, setGoals] = useState([]);
  const [year, setYear] = useReturningState('stats-year', new Date().getFullYear());
  const [isAllTime, setIsAllTime] = useReturningState('stats-alltime', false);
  const navigate = useNavigate();
  // Tapping a row of the All Time rating/decade charts opens that list
  // (Shelves → More views → Ratings / Decades); its back button returns here.
  // The whole row/column is the target, not just the bar (a one-book decade's
  // bar is a few pixels wide): each bar gets a transparent full-size
  // `background`, which carries the bar's own onClick and entry. Not the
  // chart-level onClick: its activeLabel is whichever bar was last hovered,
  // so a tap opened the previously touched bar (found in testing).
  const barEntry = (d) => d?.payload ?? d;
  const openGroup = (kind, key) => {
    if (!key) return;
    rememberScroll('/stats');
    navigate(`/${kind}/${key}`, { state: { from: '/stats' } });
  };
  const [loading, setLoading] = useState(true);
  // Back from a rating/decade list (opened by tapping a chart bar) returns to the same place.
  useRestoreScroll(!loading);
  const [error, setError] = useState(null);
  const [showGoals, setShowGoals] = useState(false);
  const c = useChartColors();
  const currencySymbol = getCurrencySymbol();

  async function load(y) {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getStats(y);
      setStats(data);
      setYear(data.year);
      setGoals(await api.getGoals(data.year));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function reloadGoals() {
    setGoals(await api.getGoals(year));
  }

  useEffect(() => {
    load(year); // the restored year when coming back from a book, else the current one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const axisProps = {
    tick: { fill: c.mutedInk, fontSize: 12 },
    tickLine: false,
    axisLine: { stroke: c.grid },
  };

  // For X axes with a growing category list (years, months) — Recharts'
  // default tick interval silently drops labels that don't fit rather than
  // shrinking them, which on a phone-width chart meant e.g. a single year
  // vanishing from the middle of "Books finished per year" with no visual
  // indication anything was hidden. Forcing interval={0} (never skip) and
  // angling the text is what actually fits every label at any width.
  const categoryAxisProps = {
    ...axisProps,
    interval: 0,
    angle: -40,
    textAnchor: 'end',
    height: 46,
  };

  const genreBars = useMemo(
    () => (stats?.genreBreakdown || []).map((g) => ({ name: g.name, count: g.count })),
    [stats]
  );

  const topAuthorsAllTimeBars = useMemo(
    () => (stats?.topAuthorsAllTime || []).map((a) => ({ name: a.author, count: a.count })),
    [stats]
  );

  const topAuthorsThisYearBars = useMemo(
    () => (stats?.topAuthorsThisYear || []).map((a) => ({ name: a.author, count: a.count })),
    [stats]
  );

  const pageLengthBars = useMemo(() => stats?.pageLengthDistribution || [], [stats]);

  const ratingBars = useMemo(
    () =>
      [1, 2, 3, 4, 5].map((r) => ({
        key: String(r),
        name: '★'.repeat(r),
        count: stats?.ratingDistribution.find((d) => d.rating === r)?.count || 0,
      })),
    [stats]
  );

  // Per-year slices of the same by-year data the All Time view's stacked
  // charts use — same source, just picking out the one row matching the
  // currently selected year instead of trending across all of them.
  const yearRatingBars = useMemo(() => {
    const row = (stats?.ratingByYear || []).find((r) => r.year === String(stats?.year));
    return (stats?.ratingYearSeries || []).map((name) => ({ name, count: row?.[name] || 0 }));
  }, [stats]);

  const yearPublicationBars = useMemo(() => {
    const row = (stats?.publicationDecadeByYear || []).find((r) => r.year === String(stats?.year));
    // Only the decades actually read that year, newest first (a row per decade, so
    // an empty decade is just not listed instead of being a blank gap).
    return (stats?.publicationDecadeSeries || [])
      .map((label) => ({ label, count: row?.[label] || 0 }))
      .filter((b) => b.count > 0)
      .reverse();
  }, [stats]);

  if (loading) return <div className="loading">Crunching your reading stats…</div>;
  if (error) return <div className="error-box">{error}</div>;
  if (!stats) return null;

  return (
    <div>
      <PageHeader title="Reading Stats" subtitle="Your reading habits at a glance.">
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              className="select"
              value={isAllTime ? 'all' : year}
              onChange={(e) => {
                if (e.target.value === 'all') {
                  setIsAllTime(true);
                } else {
                  setIsAllTime(false);
                  load(Number(e.target.value));
                }
              }}
            >
              <option value="all">All Time</option>
              {stats.availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowGoals(true)}>
              <Target size={16} strokeWidth={2} />
              Manage Goals
            </button>
          </div>
      </PageHeader>

      {!isAllTime && stats.totalBooksReadThisYear > 0 && <YearWrapupButton year={year} />}

      {!isAllTime && (() => {
        const annualGoal = goals.find((g) => g.type === 'total_books');
        const genreGoals = goals.filter((g) => g.type === 'genre');
        if (!annualGoal && genreGoals.length === 0) return null;
        return (
          <div className="chart-grid" style={{ marginBottom: 24 }}>
            {annualGoal && (
              <div className="chart-card">
                <h3>{stats.year} Reading Challenge</h3>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, annualGoal.percent)}%` }}
                  />
                </div>
                <div className="progress-label">
                  {annualGoal.count} of {annualGoal.target} books ({annualGoal.percent}%)
                  {annualGoal.count >= annualGoal.target ? (
                    <span className="goal-reached">
                      <CheckCircle2 size={14} strokeWidth={2} /> Goal reached
                    </span>
                  ) : annualGoal.pace !== undefined ? (
                    annualGoal.pace >= 0 ? (
                      ` — ${annualGoal.pace} ahead of pace`
                    ) : (
                      ` — ${Math.abs(annualGoal.pace)} behind pace`
                    )
                  ) : (
                    ''
                  )}
                </div>
              </div>
            )}
            {genreGoals.map((g) => (
              <div className="chart-card" key={g.id}>
                <h3>{g.genre_name} challenge</h3>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(100, g.percent)}%` }} />
                </div>
                <div className="progress-label">
                  {g.count} of {g.target} books ({g.percent}%)
                  {g.count >= g.target && (
                    <span className="goal-reached">
                      <CheckCircle2 size={14} strokeWidth={2} /> Goal reached
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {isAllTime ? (
        <div className="stats-grid">
          <StatCard value={stats.totalBooksRead} label="Books read (all time)" />
          <StatCard value={stats.totalPagesRead.toLocaleString()} label="Pages read (all time)" />
          <StatCard value={stats.currentlyReading} label="Currently reading" />
          <StatCard value={stats.avgRating ?? '—'} label="Average rating" />
          <StatCard value={`${currencySymbol}${stats.totalSpent.toFixed(2)}`} label="Spent on books (all time)" />
          <StatCard
            value={stats.avgSpentPerBook != null ? `${currencySymbol}${stats.avgSpentPerBook.toFixed(2)}` : '—'}
            label="Average spent per book"
          />
        </div>
      ) : (
        <div className="stats-grid">
          <StatCard value={stats.totalBooksReadThisYear} label={`Books read in ${stats.year}`} />
          <StatCard value={stats.totalPagesReadThisYear.toLocaleString()} label={`Pages read in ${stats.year}`} />
          <StatCard value={stats.avgRatingThisYear ?? '—'} label={`Average rating in ${stats.year}`} />
          <StatCard value={`${currencySymbol}${stats.totalSpentThisYear.toFixed(2)}`} label={`Spent in ${stats.year}`} />
        </div>
      )}

      {stats.uncountedRows?.length > 0 && (
        <p className="empty-hint uncounted-note">
          Not counted yet:{' '}
          {stats.uncountedRows
            .slice(0, 3)
            .map((r) => `${r.title} (${r.pages.toLocaleString()} pages)`)
            .join(', ')}
          {stats.uncountedRows.length > 3 ? ` and ${stats.uncountedRows.length - 3} more` : ''}. A book's pages are
          added to your stats once you mark it as Read.
        </p>
      )}

      <MissingDataNotes undated={stats.undatedReadCount} withoutPages={stats.noPagesReadCount} />

      {!isAllTime && <MonthCalendar key={stats.year} year={stats.year} monthly={stats.monthly} />}

      {isAllTime && stats.yearly.length > 1 && (
        <>
          <div className="section-title" style={{ marginTop: 0 }}>
            Year by year
          </div>
          <div className="chart-grid" style={{ marginBottom: 24 }}>
            <div className="chart-card">
              <h3>Books finished per year</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.yearly} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="year" {...categoryAxisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="books" fill={c.seqBlue} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="chart-card">
              <h3>Pages read per year</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.yearly} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="year" {...categoryAxisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="pages" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="pages" fill={c.seqOrange} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="chart-card">
              <h3>Reading pace per year</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.yearly} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="year" {...categoryAxisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip
                    content={<ChartTooltip suffix="pages/reading day" c={c} />}
                    cursor={{ fill: c.grid, opacity: 0.4 }}
                  />
                  <Bar dataKey="pace" fill={c.seqAqua} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="chart-card">
              <h3>Money spent per year</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.yearly} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="year" {...categoryAxisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip prefix={currencySymbol} c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="spent" fill={c.seqBlue} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {!isAllTime && (
        <div className="chart-grid">
          <div className="chart-card">
            <h3>Books finished by month ({stats.year})</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stats.monthly} margin={{ left: -20 }}>
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="month" {...categoryAxisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                <Bar dataKey="books" fill={c.seqBlue} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-card">
            <h3>Pages read by month ({stats.year})</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stats.monthly} margin={{ left: -20 }}>
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="month" {...categoryAxisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip content={<ChartTooltip suffix="pages" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                <Bar dataKey="pages" fill={c.seqOrange} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-card">
            <h3>Reading pace by month ({stats.year})</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stats.monthly} margin={{ left: -20 }}>
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="month" {...categoryAxisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip
                  content={<ChartTooltip suffix="pages/reading day" c={c} />}
                  cursor={{ fill: c.grid, opacity: 0.4 }}
                />
                <Bar dataKey="pace" fill={c.seqAqua} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-card">
            <h3>Top authors in {stats.year}</h3>
            {topAuthorsThisYearBars.length === 0 ? (
              <div className="empty-hint">Finish a book in {stats.year} to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, topAuthorsThisYearBars.length * 34)}>
                <BarChart data={topAuthorsThisYearBars} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" allowDecimals={false} {...axisProps} />
                  <YAxis type="category" dataKey="name" width={130} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqOrange} radius={[0, 4, 4, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="chart-card">
            <h3>Ratings in {stats.year}</h3>
            {yearRatingBars.every((b) => b.count === 0) ? (
              <div className="empty-hint">Rate a book you finished in {stats.year} to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={yearRatingBars} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="name" {...axisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqOrange} radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="chart-card">
            <h3>Publication years read in {stats.year}</h3>
            {yearPublicationBars.length === 0 ? (
              <div className="empty-hint">
                Add publication years to books you read in {stats.year} to see this breakdown.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, yearPublicationBars.length * 30)}>
                <BarChart data={yearPublicationBars} layout="vertical" margin={{ left: 10, right: 28 }}>
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" allowDecimals={false} domain={[0, (max) => Math.ceil(max * 1.15)]} {...axisProps} />
                  <YAxis type="category" dataKey="label" width={52} interval={0} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqBlue} radius={[0, 4, 4, 0]} maxBarSize={18}>
                    <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}

      {isAllTime && (
        <div className="chart-grid">
          <div className="chart-card">
            <h3>Book length distribution</h3>
            {pageLengthBars.every((b) => b.count === 0) ? (
              <div className="empty-hint">Add page counts to your books to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={pageLengthBars} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqBlue} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="chart-card">
            <h3>Publication year distribution</h3>
            {stats.publicationDecades.length === 0 ? (
              <div className="empty-hint">Add publication years to your books to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, stats.publicationDecades.length * 28)}>
                <BarChart
                  data={[...stats.publicationDecades].reverse()}
                  layout="vertical"
                  margin={{ left: 10, right: 28 }}
                >
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" allowDecimals={false} domain={[0, (max) => Math.ceil(max * 1.15)]} {...axisProps} />
                  <YAxis type="category" dataKey="label" width={52} interval={0} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar
                    dataKey="count"
                    fill={c.seqOrange}
                    radius={[0, 4, 4, 0]}
                    maxBarSize={18}
                    background={TAP_TARGET}
                    style={{ cursor: 'pointer' }}
                    onClick={(d) => openGroup('decades', barEntry(d)?.label?.replace(/s$/, ''))}
                  >
                    <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {stats.publicationDecades.length > 0 && <p className="chart-hint">Tap a decade to see its books.</p>}
          </div>

          <div className="chart-card">
            <h3>Avg days to finish by format</h3>
            {stats.daysToFinishByFormat.length === 0 ? (
              <div className="empty-hint">
                Set a format plus start/finish dates on finished books to see this breakdown.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={stats.daysToFinishByFormat} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="format" {...axisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="days" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="avgDays" fill={c.seqAqua} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {stats.genreByYear.length > 0 && (
            <div className="chart-card chart-card-wide">
              <h3>Genre breakdown by year</h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={stats.genreByYear} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="year" {...categoryAxisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip content={<StackedTooltip c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Legend wrapperStyle={{ fontSize: '0.78rem', color: c.secondaryInk }} />
                  {stats.genreSeries.map((name, i) => (
                    <Bar
                      key={name}
                      dataKey={name}
                      stackId="genres"
                      fill={name === 'Other' ? c.mutedInk : c.categorical[i % c.categorical.length]}
                      radius={i === stats.genreSeries.length - 1 ? [4, 4, 0, 0] : 0}
                      maxBarSize={64}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="chart-card">
            <h3>Genres in your library</h3>
            {genreBars.length === 0 ? (
              <div className="empty-hint">Add genres to your books to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, genreBars.length * 34)}>
                <BarChart data={genreBars} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" allowDecimals={false} {...axisProps} />
                  <YAxis type="category" dataKey="name" width={110} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqBlue} radius={[0, 4, 4, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="chart-card">
            <h3>Top authors (all time)</h3>
            {topAuthorsAllTimeBars.length === 0 ? (
              <div className="empty-hint">Finish a book to see this breakdown.</div>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(160, topAuthorsAllTimeBars.length * 34)}>
                <BarChart data={topAuthorsAllTimeBars} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" allowDecimals={false} {...axisProps} />
                  <YAxis type="category" dataKey="name" width={130} {...axisProps} />
                  <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                  <Bar dataKey="count" fill={c.seqAqua} radius={[0, 4, 4, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="chart-card">
            <h3>Rating distribution</h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={ratingBars}
                margin={{ left: -20 }}
              >
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="name" interval={0} {...axisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip content={<ChartTooltip suffix="books" c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
                <Bar
                  dataKey="count"
                  fill={c.seqOrange}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                  background={TAP_TARGET}
                  style={{ cursor: 'pointer' }}
                  onClick={(d) => openGroup('ratings', barEntry(d)?.key)}
                >
                  {ratingBars.map((_, i) => (
                    <Cell key={i} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="chart-hint">Tap a rating to see those books.</p>
          </div>
        </div>
      )}

      {showGoals && (
        <GoalsModal
          year={stats.year}
          goals={goals}
          genreOptions={stats.genreBreakdown}
          onClose={() => setShowGoals(false)}
          onChanged={reloadGoals}
        />
      )}
    </div>
  );
}
