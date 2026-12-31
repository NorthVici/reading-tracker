// Saved web covers that Find missing covers has already checked and found to be
// real covers (not a "no image" picture), so later runs skip them. Kept only in
// this phone's localStorage: a new phone (or cleared storage) simply checks
// everything again. Keyed by URL, so a changed cover is checked afresh.
const KEY = 'coverChecked';

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

let cache = null;
const set = () => (cache ??= load());

export function isCoverChecked(url) {
  return set().has(url);
}

export function rememberCheckedCovers(urls) {
  if (!urls.length) return;
  const s = set();
  urls.forEach((u) => u && s.add(u));
  try {
    localStorage.setItem(KEY, JSON.stringify([...s]));
  } catch {
    // Storage full or blocked: covers just get checked again next time.
  }
}

export function forgetCheckedCover(url) {
  const s = set();
  if (s.delete(url)) {
    try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* ignore */ }
  }
}
