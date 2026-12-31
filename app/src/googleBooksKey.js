// The user's own Google Books API key (optional). Without one, Google's shared
// anonymous quota is almost always used up, so Find missing covers can only search
// Open Library. The key is restricted (in Google Cloud) to the app's website and to
// the Books API, so it's safe in a browser — but it is still kept ONLY in this
// device's localStorage: never in the built site, the GitHub repo or a backup.

const STORAGE_KEY = 'googleBooksKey';

export function getGoogleKey() {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setGoogleKey(key) {
  try {
    if (key) localStorage.setItem(STORAGE_KEY, key);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage disabled — nothing to keep
  }
}

// Adds &key=… to a Google Books URL when a key is saved.
export function withGoogleKey(url) {
  const key = getGoogleKey();
  return key ? `${url}&key=${encodeURIComponent(key)}` : url;
}

// One real lookup (The Hobbit's ISBN) to see whether Google accepts the key.
// Returns { ok: true } | { ok: false, offline?: true, message }.
export async function testGoogleKey(key) {
  let res;
  try {
    res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=isbn:9780261102217&maxResults=1&key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(15000) }
    );
  } catch {
    return { ok: false, offline: true, message: "Couldn't reach Google to check the key. Check your internet connection." };
  }
  if (res.ok) return { ok: true };
  let detail = '';
  try {
    detail = (await res.json())?.error?.message || '';
  } catch {
    // not JSON
  }
  return { ok: false, message: explainGoogleError(res.status, detail) };
}

// Plain-English reason for a refused Google request.
export function explainGoogleError(status, detail = '') {
  const d = detail.toLowerCase();
  if (d.includes('referer') || d.includes('referrer')) {
    return "Google refused the key from this website. In Google Cloud, check the key's website restriction is https://northvici.github.io/* (it can take a few minutes to start working).";
  }
  if (d.includes('not valid') || d.includes('invalid')) return "Google says this key isn't valid — check it was copied in full.";
  if (d.includes('has not been used') || d.includes('disabled') || d.includes('not enabled')) {
    return 'The Books API isn’t switched on for this key’s project — enable it in Google Cloud (APIs & Services → Library → Books API).';
  }
  if (d.includes('api_key_service_blocked') || d.includes('blocked')) {
    return 'This key isn’t allowed to use the Books API — in Google Cloud, tick Books API under the key’s API restrictions.';
  }
  if (status === 429) return "Today's Google Books allowance for this key is used up. It resets daily.";
  return `Google refused the request (${status}${detail ? `: ${detail}` : ''}).`;
}
