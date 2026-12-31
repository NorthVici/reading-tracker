import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Shelves from './pages/Shelves.jsx';
import ShelfPage from './pages/ShelfPage.jsx';
import BookDetail from './pages/BookDetail.jsx';
import Wishlist from './pages/Wishlist.jsx';
import Purchased from './pages/Purchased.jsx';
import SeriesList from './pages/SeriesList.jsx';
import SeriesDetail from './pages/SeriesDetail.jsx';
import AuthorList from './pages/AuthorList.jsx';
import AuthorDetail from './pages/AuthorDetail.jsx';
import GenreList from './pages/GenreList.jsx';
import GenreDetail from './pages/GenreDetail.jsx';
import RatingList from './pages/RatingList.jsx';
import RatingDetail from './pages/RatingDetail.jsx';
import DecadeList from './pages/DecadeList.jsx';
import DecadeDetail from './pages/DecadeDetail.jsx';
import BottomNav from './components/BottomNav.jsx';
import LoadErrorBoundary from './components/LoadErrorBoundary.jsx';
import { SearchProvider } from './SearchProvider.jsx';
import { applyStoredAccent, applyStoredTheme } from './theme.js';

// Stats (the charting library) and Settings (CSV import, the Tidy up tools) are the
// two heavy, rarely-opened screens, so they load on demand instead of making every
// launch download them. They are still fetched in the background shortly after the
// app opens (see below) so the service worker has cached them for offline use.
const loadStats = () => import('./pages/Stats.jsx');
const loadSettings = () => import('./pages/Settings.jsx');
// If a screen's file can't be fetched (the app was opened before an update replaced
// it), reload once to pick up the new version; LoadErrorBoundary handles a repeat.
function lazyScreen(load) {
  return lazy(() =>
    load().then(
      (module) => {
        try {
          sessionStorage.removeItem('chunk-reload');
        } catch {
          // storage unavailable
        }
        return module;
      },
      (err) => {
        try {
          if (sessionStorage.getItem('chunk-reload') !== '1') {
            sessionStorage.setItem('chunk-reload', '1');
            window.location.reload();
            return new Promise(() => {}); // stay on the spinner until the reload lands
          }
        } catch {
          // storage unavailable — fall through to the error screen
        }
        throw err;
      }
    )
  );
}
const Stats = lazyScreen(loadStats);
const Settings = lazyScreen(loadSettings);

// No global top bar any more: each page draws its own header (see
// components/PageHeader.jsx), which is also where the search button lives.
export default function App() {
  useEffect(() => {
    applyStoredAccent();
    applyStoredTheme();
    // Once the first screen is up, quietly fetch the lazy screens (browser cache +
    // service worker) so they open instantly and work with no connection.
    const warm = () => {
      loadStats().catch(() => {});
      loadSettings().catch(() => {});
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(warm, { timeout: 4000 }) : setTimeout(warm, 2000);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : clearTimeout(idle));
  }, []);

  return (
    <SearchProvider>
      <div className="app-shell">
        <main className="page-padding">
          <LoadErrorBoundary>
          <Suspense fallback={<div className="loading">Loading…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/shelves" element={<Shelves />} />
            <Route path="/shelves/:status" element={<ShelfPage />} />
            <Route path="/books/:id" element={<BookDetail />} />
            <Route path="/series" element={<SeriesList />} />
            <Route path="/series/:name" element={<SeriesDetail />} />
            <Route path="/authors" element={<AuthorList />} />
            <Route path="/authors/:name" element={<AuthorDetail />} />
            <Route path="/genres" element={<GenreList />} />
            <Route path="/genres/:name" element={<GenreDetail />} />
            <Route path="/ratings" element={<RatingList />} />
            <Route path="/ratings/:key" element={<RatingDetail />} />
            <Route path="/decades" element={<DecadeList />} />
            <Route path="/decades/:key" element={<DecadeDetail />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/purchased" element={<Purchased />} />
            <Route path="/to-read-later" element={<Navigate to="/shelves/to_read" replace />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
          </Suspense>
          </LoadErrorBoundary>
        </main>

        <BottomNav />
      </div>
    </SearchProvider>
  );
}
