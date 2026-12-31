import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { Star } from 'lucide-react';
import BookGroupDetail from '../components/BookGroupDetail.jsx';
import { SORT_OPTIONS_DEFAULT } from '../sort.js';
import { booksWithRating, ratingLabel } from '../bookGroups.js';

// /ratings/:key — every book with that rating (5…1), or finished books with
// none ("none"). Newest read first by default.
export default function RatingDetail() {
  const { key } = useParams();
  const select = useCallback((books) => booksWithRating(books, key), [key]);
  return (
    <BookGroupDetail
      key={key}
      groupKey={`rating:${key}`}
      title={ratingLabel(key)}
      kind="Rating"
      icon={Star}
      select={select}
      back={{ to: '/ratings', label: 'Ratings' }}
      sortOptions={SORT_OPTIONS_DEFAULT}
      defaultSort="date_read"
    />
  );
}
