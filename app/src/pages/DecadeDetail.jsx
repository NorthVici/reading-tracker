import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import BookGroupDetail from '../components/BookGroupDetail.jsx';
import { SORT_OPTIONS_DEFAULT, SORT_OPTIONS_PUBLISHED } from '../sort.js';
import { UNKNOWN_DECADE, booksInDecade, decadeLabel } from '../bookGroups.js';

const firstPublished = (book) => (book.publication_year != null ? `First published ${book.publication_year}` : null);

// /decades/:key — books first published in that decade (key = its first year,
// e.g. 1890), oldest first with the year on each row; or "unknown" for books
// with no first-published year (a list of years to fill in).
export default function DecadeDetail() {
  const { key } = useParams();
  const unknown = key === UNKNOWN_DECADE;
  const select = useCallback((books) => booksInDecade(books, key), [key]);
  return (
    <BookGroupDetail
      key={key}
      groupKey={`decade:${key}`}
      title={decadeLabel(key)}
      kind={unknown ? 'No first-published year' : 'First published'}
      icon={CalendarRange}
      select={select}
      back={{ to: '/decades', label: 'Decades' }}
      sortOptions={unknown ? SORT_OPTIONS_DEFAULT : SORT_OPTIONS_PUBLISHED}
      defaultSort={unknown ? 'alphabetical' : 'published'}
      note={unknown ? null : firstPublished}
    />
  );
}
