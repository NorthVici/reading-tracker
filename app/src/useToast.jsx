import { useCallback, useEffect, useRef, useState } from 'react';

// A tiny "it worked" confirmation: `const [toast, flash] = useToast()`, render
// `{toast}` once in the page, call `flash('Saved')` after an action succeeds.
export function useToast() {
  const [message, setMessage] = useState(null);
  const timer = useRef(null);

  const flash = useCallback((msg) => {
    setMessage(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2200);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const toast = message ? (
    <div className="toast" role="status">
      {message}
    </div>
  ) : null;

  return [toast, flash];
}
