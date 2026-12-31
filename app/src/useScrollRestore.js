import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Tapping a book and coming back used to rebuild the list page from scratch, so
// you landed at the top (and a search/filter was gone). Pages here are separate
// routes that unmount, so the position is kept in sessionStorage: a list calls
// rememberScroll() just before navigating to a book, and when it is shown again
// "from a book" it scrolls back once its rows have rendered.
//
// "From a book" = BookDetail's back buttons navigate with { restoreScroll: true },
// or the browser/phone back gesture (navigation type POP). Arriving any other way
// (a bottom-nav tab, a fresh link) starts at the top as before.
const key = (path) => `scroll:${path}`;

export function rememberScroll(path) {
  try {
    sessionStorage.setItem(key(path), String(Math.round(window.scrollY)));
  } catch {
    // storage unavailable — falls back to starting at the top
  }
}

export function isReturning(location, navType) {
  return Boolean(location.state?.restoreScroll) || navType === 'POP';
}

// Call with ready = "the list has finished loading". Restores once.
export function useRestoreScroll(ready) {
  const location = useLocation();
  const navType = useNavigationType();
  // Once per visit: a later reload on the same page (e.g. Stats' year picker
  // flips `ready` off and on) mustn't jump back to the saved position.
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current || !isReturning(location, navType)) return;
    done.current = true;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(key(location.pathname))) || 0;
    } catch {
      y = 0;
    }
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
    // restore once per arrival, when the rows first become ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}

// useState that survives going to a book and coming back (same rule as the scroll
// position: restored only on "back", a fresh visit starts from `initial`). Used for
// selections that aren't part of the URL — Purchased's year, Wishlist's sort,
// Stats' year and the calendar month — which used to reset every time you opened a
// book from them and came back.
export function useReturningState(key, initial) {
  const location = useLocation();
  const navType = useNavigationType();
  const [value, setValue] = useState(() => {
    if (isReturning(location, navType)) {
      try {
        const saved = sessionStorage.getItem(`rs:${key}`);
        if (saved !== null) return JSON.parse(saved);
      } catch {
        // fall through to the default
      }
    }
    return typeof initial === 'function' ? initial() : initial;
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(`rs:${key}`, JSON.stringify(value));
    } catch {
      // storage unavailable — just not remembered
    }
  }, [key, value]);
  return [value, setValue];
}
