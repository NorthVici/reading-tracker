import { useState } from 'react';
import PickForMeModal from './PickForMeModal.jsx';

// The "Pick for me" button beside the To Read shelf's book count.
export default function PickForMeButton({ onChanged }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm bulk-open" onClick={() => setOpen(true)}>
        Pick for me
      </button>
      {open && <PickForMeModal onClose={() => setOpen(false)} onChanged={onChanged} />}
    </>
  );
}
