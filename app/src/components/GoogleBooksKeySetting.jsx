import { useState } from 'react';
import { getGoogleKey, setGoogleKey, testGoogleKey } from '../googleBooksKey.js';

// Settings → Google Books: paste, check, replace or remove the user's own key.
export default function GoogleBooksKeySetting() {
  const [saved, setSaved] = useState(getGoogleKey());
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok: boolean, text }

  async function save() {
    const key = draft.trim();
    if (!key) return;
    setBusy(true);
    setMsg(null);
    const result = await testGoogleKey(key);
    setBusy(false);
    if (result.ok || result.offline) {
      setGoogleKey(key);
      setSaved(key);
      setDraft('');
      setMsg(
        result.ok
          ? { ok: true, text: 'Key works — Find missing covers will now search Google Books too.' }
          : { ok: false, text: `Saved, but not checked: ${result.message}` }
      );
    } else {
      setMsg({ ok: false, text: `Not saved. ${result.message}` });
    }
  }

  async function check() {
    setBusy(true);
    setMsg(null);
    const result = await testGoogleKey(saved);
    setBusy(false);
    setMsg(result.ok ? { ok: true, text: 'Key works.' } : { ok: false, text: result.message });
  }

  function remove() {
    setGoogleKey('');
    setSaved('');
    setMsg({ ok: true, text: 'Key removed from this phone.' });
  }

  return (
    <>
      <div className="section-title">Google Books</div>
      <p className="empty-hint" style={{ marginTop: 0 }}>
        Optional. With your own Google Books key, Find missing covers searches Google Books as well as Open Library.
        The key is kept on this phone only — it isn't in backups, so add it again on a new phone.
      </p>
      {saved ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, minWidth: 0 }}>Key saved …{saved.slice(-4)}</span>
          <button className="btn btn-secondary" onClick={check} disabled={busy}>
            {busy ? 'Checking…' : 'Check'}
          </button>
          <button className="btn btn-secondary" onClick={remove} disabled={busy}>
            Remove
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="Paste your key (AIza…)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            style={{ flex: 1 }}
          />
          <button className="btn" onClick={save} disabled={busy || !draft.trim()}>
            {busy ? 'Checking…' : 'Save'}
          </button>
        </div>
      )}
      {msg && (
        <p className="empty-hint" style={{ marginTop: 8, color: msg.ok ? undefined : 'var(--danger)' }}>
          {msg.text}
        </p>
      )}
    </>
  );
}
