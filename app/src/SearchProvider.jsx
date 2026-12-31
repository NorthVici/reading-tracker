import { useEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { SearchContext } from './useSearch.js';
import LibrarySearchModal from './components/LibrarySearchModal.jsx';
import { isReturning } from './useScrollRestore.js';

const KEY = 'library-search';

// Owns the one library-search modal for the whole app, so any page header can
// offer a search button without each page mounting its own copy.
//
// Opening a result closes the modal (it navigates to the book). Coming back from
// that book used to leave you on the page with the search gone, so the query is
// remembered when a result is tapped and the modal re-opens with it — only on the
// way back (see isReturning), to the same page it was opened from.
export function SearchProvider({ children }) {
  const location = useLocation();
  const navType = useNavigationType();
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (!saved) return;
      if (isReturning(location, navType) && saved.path === location.pathname) {
        sessionStorage.removeItem(KEY);
        setSeed(saved.query);
        setOpen(true);
      } else if (!location.pathname.startsWith('/books/')) {
        sessionStorage.removeItem(KEY); // went somewhere else instead of coming back
      }
    } catch {
      // storage unavailable — search just isn't restored
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  function remember(query) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ path: location.pathname, query }));
    } catch {
      // storage unavailable
    }
  }

  return (
    <SearchContext.Provider
      value={{
        openSearch: () => {
          setSeed('');
          setOpen(true);
        },
      }}
    >
      {children}
      {open && <LibrarySearchModal initialQuery={seed} onResultOpened={remember} onClose={() => setOpen(false)} />}
    </SearchContext.Provider>
  );
}
