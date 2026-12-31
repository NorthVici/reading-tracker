import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// The round back button used on every sub-page (and inside the Series/Book
// hero cards). `label` is only for screen readers — "Back to Shelves".
export default function BackButton({ to, label }) {
  const navigate = useNavigate();
  return (
    <button type="button" className="round-back" onClick={() => navigate(to)} aria-label={`Back to ${label}`}>
      <ArrowLeft size={20} strokeWidth={2.5} />
    </button>
  );
}
