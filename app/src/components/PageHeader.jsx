import { Search } from 'lucide-react';
import { useSearch } from '../useSearch.js';
import BackButton from './BackButton.jsx';

// The header every page uses instead of the old global brand bar: an optional
// round back button, the page title + subtitle, and a round search button in
// the top-right corner. `children` are extra controls (a year picker, an Add
// button…) that sit beside or, on a narrow screen, under the title.
export default function PageHeader({ title, subtitle, eyebrow, back, children }) {
  const { openSearch } = useSearch();
  return (
    <div className={`page-top${back ? ' has-back' : ''}`}>
      <button type="button" className="round-icon-btn page-search" onClick={openSearch} aria-label="Search your library">
        <Search size={18} strokeWidth={2.25} />
      </button>
      {back && (
        <div className="back-row">
          <BackButton to={back.to} label={back.label} />
        </div>
      )}
      <div className="page-header">
        <div className="page-header-main">
          {eyebrow && <div className="home-eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
